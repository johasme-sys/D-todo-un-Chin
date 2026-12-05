import { Component, h, render, useEffect, useReducer, useRef, useState } from './preact.js';
import htm from './htm.js';
import { createSession, useSession } from './session.js';
import { POKER_INITIAL_STATE, POKER_ROOM_ID, POKER_ROOM_IDS, PokerRoom, pokerReducer } from './poker.js';
import { BILLIARDS_INITIAL_STATE, BILLIARDS_ROOM_ID, BILLIARDS_ROOM_IDS, BilliardsRoom, billiardsReducer } from './billiards.js';
import { DOMINO_INITIAL_STATE, DOMINO_RESULT_DISPLAY_MS, DOMINO_ROOM_ID, DOMINO_ROOM_IDS, DominoRoom, createDominoDeal, dominoReducer } from './domino.js';
import { RADIO_APP_ADMIN_ID, RADIO_INITIAL_STATE, RADIO_ROOM_ID, RadioRoom, radioReducer, radioUserId } from './radio.js';
import { ECONOMY_INITIAL_STATE, DonorPrizePortal, OwnedItemsPanel, RoomGiftArtwork, SHOP_ITEMS, ShopPanel, StickerDisplay, StickerPicker, addEconomyEarnings, economyReducer, playCosmeticSound } from './shop.js';
import { EFECTOS_RESTRINGIDOS, isRestrictedEffect } from './efectos-restringidos.js';
import { PREMIOS_DONANTES } from './premios-donantes.js';

const html = htm.bind(h);
const ROUND_MS = 60_000;
const MAX_REGISTRADOS = 25;
const OFFICIAL_ADMIN_NICK = 'P@nd@S';
const HOLIDAY_TRACKS = [
  'villancicos/campana sobre campana (converted by happyscribe.com).mp3',
  'villancicos/feliz navidad (converted by happyscribe.com).mp3',
  'villancicos/We Wish You a Merry Christmas Instrumental Jingle Punks (converted by happyscribe.com).mp3',
];
const HOLIDAY_TRACK_DURATION_MS = 60_000;
const HOLIDAY_AUTO_START_SESSION_KEY = 'trivia-holiday-autoplayed-v1';
const STOP_STORAGE_KEY = 'trivia-stop-state-v1';
const SOLO_STOP_STORAGE_KEY = 'trivia-solo-stop-v1';
const WRITTEN_TOP_STORAGE_KEY = 'topTrivia';
const STOP_ROOM_ID = 'sala_stop_global';
const STOP_ROOM_IDS = Array.from({ length: 5 }, (_, index) => index === 0 ? STOP_ROOM_ID : `${STOP_ROOM_ID}-${index + 1}`);
const WRITTEN_ROOM_ID = 'trivia-sala-global';
const SIMON_ROOM_ID = 'sala_global_simon_dice';
const SIMON_ROOM_IDS = Array.from({ length: 5 }, (_, index) => index === 0 ? SIMON_ROOM_ID : `${SIMON_ROOM_ID}-${index + 1}`);
const STOP_DRAFT_STORAGE_KEY = 'trivia-stop-draft-v1';
const ROOM_PRESENCE_HEARTBEAT_MS = 1_000;
const ROOM_PRESENCE_TIMEOUT_MS = 6_000;
const LOCAL_ENTRY_NAME_KEY = 'apodo';
const PLAYER_NAME_STORAGE_KEY = 'jugador_nombre';
const REMEMBERED_ENTRY_NAME_KEY = 'trivia-entry-name-remembered-v1';
const REMEMBERED_ENTRY_CREDENTIAL_KEY = 'trivia-entry-credential-v1';
const SIGNED_IN_SESSION_KEY = 'trivia-signed-in-session-v1';
const SESSION_GAME_MODE_KEY = 'modo';
const LEGACY_ENTRY_NAME_KEY = 'dTodoUnChin_apodo';
const OLDER_ENTRY_NAME_KEY = 'trivia-entry-name';
const LOCAL_CLIENT_ID_KEY = 'trivia-client-id';
const APP_ADMIN_RADIO_ID = RADIO_APP_ADMIN_ID;
const CLAVE_REGEX = /^[A-Za-z0-9_-]{8}$/;
function claveValida(clave) { return CLAVE_REGEX.test(String(clave || '')); }

function donationCodeFromMessage(value) {
  const text = String(value || '');
  const labelled = text.match(/\b(?:clave|c[oó]digo)(?:\s+(?:generada|personal|de\s+(?:un\s+solo\s+)?(?:canje|acceso)))?\s*[:#]\s*([A-Z0-9-]{8,24})\b/i);
  if (labelled) return labelled[1].toUpperCase();
  const generated = text.match(/\b[A-F0-9]{16}\b/i);
  return generated ? generated[0].toUpperCase() : '';
}

function isOfficialAdminAccount(state, addr) {
  const identity = String(addr || '');
  const profileId = state?.profileByAddr?.[identity];
  const profile = state?.appProfiles?.[profileId];
  return !!identity && profileId === accountIdFromName(OFFICIAL_ADMIN_NICK)
    && !!profile
    && normalizeProfileName(profile.name) === normalizeProfileName(OFFICIAL_ADMIN_NICK);
}

function isSharedAppAdministrator(state, addr) {
  const identity = String(addr || '');
  return isOfficialAdminAccount(state, identity)
    && Array.isArray(state?.sharedAdmins) && state.sharedAdmins.includes(identity);
}

function hasDonationReward(state, addr) {
  const identity = String(addr || '');
  const account = state?.profileByAddr?.[identity] || identity;
  return !!(state?.donationRewards?.[account] || state?.donationRewards?.[identity]);
}
const APP_VIEW_STORAGE_KEY = 'trivia-app-view-v1';
const LOCAL_TRIVIA_STATE_KEY = 'trivia-local-game-v1';
const ROOM_ACCENT_STORAGE_KEY = 'trivia-room-accent-colors-v1';
const ROOM_ACCENT_OPTIONS = [
  { label: 'Lima', value: '#a9f36b' },
  { label: 'Azul cielo', value: '#65b8ff' },
  { label: 'Violeta', value: '#c084fc' },
  { label: 'Rosa', value: '#ff73b7' },
  { label: 'Naranja', value: '#ffb454' },
  { label: 'Turquesa', value: '#55d6be' },
  { label: 'Coral', value: '#ff7185' },
  { label: 'Oro', value: '#ffd166' },
];
const ROOM_TRIVIA_MODES = new Set(['written', 'word', 'order', 'choice']);
const SIMON_COLORS = ['red', 'blue', 'green', 'yellow', 'purple', 'orange', 'pink', 'cyan', 'teal', 'white'];
const SIMON_NUMBERS = Array.from({ length: 10 }, (_, index) => String(index + 1));
const SIMON_WORDS = ['SOL', 'LUNA', 'MAR', 'FLOR', 'GATO', 'CASA', 'LIBRO', 'NUBE', 'RÍO', 'FUEGO'];
const SIMON_MODE_ITEMS = { colors: SIMON_COLORS, numbers: SIMON_NUMBERS, words: SIMON_WORDS };
const SIMON_MODE_LABELS = { colors: '10 COLORES', numbers: '10 NÚMEROS', words: '10 PALABRAS' };
const STOP_CATEGORIES = ['Nombre', 'Apellido', 'País', 'Ciudad', 'Artista', 'Color', 'Animal', 'Cosa'];
const STOP_LETTERS = 'ABCDEFGHIJKLMNÑOPQRSTUVWXYZ'.split('');
function stopLetterForRound(roomId, round) {
  const roomOffset = Array.from(String(roomId || STOP_ROOM_ID)).reduce((sum, character) => sum + character.charCodeAt(0), 0);
  const safeRound = Math.max(1, Math.floor(Number(round) || 1));
  return STOP_LETTERS[(roomOffset + (safeRound - 1) * 7) % STOP_LETTERS.length];
}
const STOP_ROUND_MS = 3 * 60 * 1000;
const STOP_REVIEW_MS = 160_000;
const STOP_NEXT_ROUND_DELAY_MS = 10_000;
const STOP_INITIAL_STATE = {
  roomId: STOP_ROOM_ID,
  phase: 'lobby', players: [], turnQueue: [], categories: STOP_CATEGORIES.slice(), round: 0,
  letter: '', startedAt: 0, deadline: 0, reviewDeadline: 0, reviewReason: '',
  answers: {}, answerVotes: {}, reviewSubmitted: {}, reviewed: {}, scores: {}, ranking: {}, result: null,
};

function makeRoomStateMap(initialState, roomIds) {
  return Object.fromEntries(roomIds.map((roomId) => [roomId, { ...initialState, roomId }]));
}

function mergeBackupTree(current, incoming) {
  if (incoming == null) return current;
  if (typeof incoming === 'number' && Number.isFinite(incoming)) {
    return Math.max(Number(current) || 0, incoming);
  }
  if (Array.isArray(incoming)) {
    const prior = Array.isArray(current) ? current : [];
    const merged = prior.slice();
    incoming.forEach((value) => {
      const exists = merged.some((existing) => {
        if (Object.is(existing, value)) return true;
        if (existing && value && typeof existing === 'object' && typeof value === 'object') {
          const existingId = existing.id || existing.giftId || existing.profileId;
          const valueId = value.id || value.giftId || value.profileId;
          if (existingId && valueId) return existingId === valueId;
          try { return JSON.stringify(existing) === JSON.stringify(value); } catch { return false; }
        }
        return false;
      });
      if (!exists) merged.push(value);
    });
    return Array.isArray(current) && merged.length === prior.length ? current : merged;
  }
  if (incoming && typeof incoming === 'object') {
    const prior = current && typeof current === 'object' && !Array.isArray(current) ? current : {};
    let changed = !current || typeof current !== 'object' || Array.isArray(current);
    const next = { ...incoming, ...prior };
    Object.keys(incoming).forEach((key) => {
      const merged = mergeBackupTree(prior[key], incoming[key]);
      if (merged !== prior[key]) { next[key] = merged; changed = true; }
    });
    return changed ? next : current;
  }
  return current == null || current === '' ? incoming : current;
}

function mergeBackupStats(current, incoming) {
  if (!incoming || typeof incoming !== 'object') return current;
  const fields = [
    'scores', 'weeklyScores', 'ranking', 'badges', 'badgeCounts',
    'balances', 'cooldowns', 'sidePots', 'sidePotPlayers', 'sidePotJoinOpen',
    'lastMatchWinner', 'winnerReplays', 'lastWinner', 'winnerStreak', 'winStreaks',
    'quizScores', 'userPoints', 'registrations', 'identifiers', 'identifierNames',
    'roomColors', 'djAccessories', 'djEquipped', 'itemRaffle',
  ];
  let next = current;
  fields.forEach((field) => {
    if (!incoming[field] || typeof incoming[field] !== 'object') return;
    const base = next === current ? current : next;
    const merged = mergeBackupTree(base?.[field] || {}, incoming[field]);
    if (merged !== base?.[field]) next = { ...(next === current ? current : next), [field]: merged };
  });
  return next;
}

function mergeBackupRoomMap(currentRooms, savedRooms) {
  if (!savedRooms || typeof savedRooms !== 'object') return currentRooms;
  let nextRooms = currentRooms || {};
  Object.entries(savedRooms).forEach(([roomId, saved]) => {
    if (!saved || typeof saved !== 'object') return;
    const current = nextRooms[roomId] || {};
    const merged = mergeBackupStats(current, saved);
    if (merged !== current) {
      if (nextRooms === currentRooms || nextRooms === (currentRooms || {})) nextRooms = { ...(currentRooms || {}) };
      nextRooms[roomId] = merged;
    }
  });
  return nextRooms;
}

function makeBackupStats(source, extraFields = []) {
  const result = {};
  const fields = [...new Set([
    'scores', 'weeklyScores', 'ranking', 'badges', 'badgeCounts',
    ...extraFields,
  ])];
  fields.forEach((key) => {
    const value = source?.[key];
    if (value && typeof value === 'object') result[key] = value;
    else if (typeof value === 'number' || typeof value === 'string') result[key] = value;
  });
  return result;
}

function makeProfileDataBackup(state) {
  const roomStats = (rooms, extraFields = []) => Object.fromEntries(
    Object.entries(rooms || {}).map(([roomId, room]) => [roomId, makeBackupStats(room, extraFields)]),
  );
  return {
    format: 'd-todo-un-chin-profile-backup',
    version: 2,
    exportedAt: Date.now(),
    appProfiles: state.appProfiles || {},
    profileByAddr: state.profileByAddr || {},
    appRegistrations: state.appRegistrations || {},
    trialRegistrations: state.trialRegistrations || {},
    choiceProfileNames: state.choice?.profileNames || {},
    profileColors: state.choice?.profileColors || {},
    profileAvatars: state.choice?.profileAvatars || {},
    profileLikes: state.choice?.profileLikes || {},
    profileLikedBy: state.choice?.profileLikedBy || {},
    appFeedback: state.appFeedback || { ratings: {}, thumbs: {}, suggestions: [] },
    profilePvBlocks: state.profilePvBlocks || {},
    paypalDonationNotices: state.paypalDonationNotices || [],
    economy: state.economy || ECONOMY_INITIAL_STATE,
    radioStickerUses: state.radioStickerUses || {},
    radioItemRaffleClaims: state.radioItemRaffleClaims || {},
    shopRestrictions: Array.isArray(state.shopRestrictions) ? state.shopRestrictions : [],
    donationRewards: state.donationRewards || {},
    donationPrizeCatalog: state.donationPrizeCatalog || [],
    donationKeys: state.donationKeys || {},
    donationClaims: state.donationClaims || {},
    adminCredential: state.adminCredential || null,
    adminPinHash: state.adminPinHash || '',
    adminAuthNonces: state.adminAuthNonces || [],
    firstPlaces: state.firstPlaces || {},
    badgePoints: state.badgePoints || {},
    superGoldCounts: state.superGoldCounts || {},
    badgeCycle: state.badgeCycle || '',
    games: {
      choice: makeBackupStats(state.choice),
      written: makeBackupStats(state.written),
      word: makeBackupStats(state.word),
      order: makeBackupStats(state.order),
      simonRooms: roomStats(state.simonRooms, ['cooldowns', 'lastMatchWinner', 'winnerReplays']),
      stopRooms: roomStats(state.stopRooms),
      pokerRooms: roomStats(state.pokerRooms, ['balances', 'cooldowns', 'sidePots', 'sidePotPlayers', 'sidePotJoinOpen']),
      billiardsRooms: roomStats(state.billiardsRooms, ['cooldowns', 'lastWinner', 'winnerStreak']),
      dominoRooms: roomStats(state.dominoRooms, ['cooldowns', 'winStreaks']),
      radio: makeBackupStats(state.radio, [
        'quizScores', 'userPoints', 'registrations', 'identifiers', 'identifierNames',
        'roomColors', 'djAccessories', 'djEquipped', 'itemRaffle',
      ]),
    },
  };
}

function validProfileDataBackup(backup) {
  return !!backup && backup.format === 'd-todo-un-chin-profile-backup' && [1, 2].includes(backup.version)
    && backup.appProfiles && typeof backup.appProfiles === 'object' && !Array.isArray(backup.appProfiles)
    && backup.profileByAddr && typeof backup.profileByAddr === 'object' && !Array.isArray(backup.profileByAddr)
    && backup.economy && typeof backup.economy === 'object' && !Array.isArray(backup.economy)
    && backup.games && typeof backup.games === 'object' && !Array.isArray(backup.games);
}

function createRoomStateReducer(baseReducer, initialState, roomIds, defaultRoomId, backupKey = '') {
  return (rooms, payload) => {
    if (payload?.type === '__reset__') return makeRoomStateMap(initialState, roomIds);
    if (payload?.type === 'profileDataRestore') {
      if (payload.verifiedBackupImport !== true || !backupKey) return rooms;
      return mergeBackupRoomMap(rooms, payload.backup?.games?.[backupKey]);
    }
    if (payload?.type === 'badgeCycleReset') {
      if (payload.verifiedBadgeCycleReset !== true || payload.resetScoreboards !== true) return rooms;
      let nextRooms = rooms;
      roomIds.forEach((roomId) => {
        const current = nextRooms?.[roomId] || { ...initialState, roomId };
        const next = resetScoreboardState(current, payload);
        if (next !== current) nextRooms = { ...(nextRooms || {}), [roomId]: next };
      });
      return nextRooms;
    }
    if (payload?.type === 'weeklyReset') {
      let nextRooms = rooms;
      roomIds.forEach((roomId) => {
        const current = nextRooms?.[roomId] || { ...initialState, roomId };
        const next = baseReducer(current, { ...payload, roomId });
        if (next !== current) nextRooms = { ...(nextRooms || {}), [roomId]: next };
      });
      return nextRooms;
    }
    const roomId = roomIds.includes(payload?.roomId) ? payload.roomId : defaultRoomId;
    const current = rooms?.[roomId] || { ...initialState, roomId };
    const next = baseReducer(current, { ...payload, roomId });
    return next === current ? rooms : { ...rooms, [roomId]: next };
  };
}

function hasStopSnapshot(state) {
  return !!state && (state.phase !== 'lobby' || Number(state.round) > 0
    || (state.players || []).length > 0 || Object.keys(state.scores || {}).length > 0);
}

function readSavedStopState() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(STOP_STORAGE_KEY) || 'null');
    if (!saved || !Array.isArray(saved.players) || !Array.isArray(saved.categories)) return null;
    return { ...STOP_INITIAL_STATE, ...saved, roomId: STOP_ROOM_ID };
  } catch { return null; }
}

function readSavedSoloStopState() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(SOLO_STOP_STORAGE_KEY) || 'null');
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return { ...STOP_INITIAL_STATE, categories: STOP_CATEGORIES.slice() };
    return { ...STOP_INITIAL_STATE, ...saved, roomId: STOP_ROOM_ID, categories: Array.isArray(saved.categories) ? saved.categories : STOP_CATEGORIES.slice() };
  } catch { return { ...STOP_INITIAL_STATE, categories: STOP_CATEGORIES.slice() }; }
}

function readSavedWrittenTop() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(WRITTEN_TOP_STORAGE_KEY) || 'null');
    const currentWeek = weekKeyFromTimestamp(Date.now());
    if (!saved || saved.week !== currentWeek || !Array.isArray(saved.entries)) return [];
    return saved.entries.map((entry) => ({
      id: String(entry?.id || ''),
      nombre: String(entry?.nombre || entry?.name || 'Jugador').trim() || 'Jugador',
      puntos: Math.max(0, Number(entry?.puntos ?? entry?.points) || 0),
    })).filter((entry) => entry.puntos > 0);
  } catch { return []; }
}

function mergeWrittenTop(saved, current) {
  const merged = (Array.isArray(saved) ? saved : []).map((entry) => ({ ...entry }));
  (Array.isArray(current) ? current : []).forEach((entry) => {
    const nameKey = normalizeProfileName(entry.nombre);
    const index = merged.findIndex((item) => (entry.id && item.id === entry.id)
      || (!item.id && normalizeProfileName(item.nombre) === nameKey));
    if (index < 0) {
      merged.push({ id: String(entry.id || ''), nombre: String(entry.nombre || 'Jugador'), puntos: Math.max(0, Number(entry.puntos) || 0) });
      return;
    }
    const previous = merged[index];
    merged[index] = {
      id: String(entry.id || previous.id || ''),
      nombre: String(entry.nombre || previous.nombre || 'Jugador'),
      puntos: Math.max(Number(previous.puntos) || 0, Number(entry.puntos) || 0),
    };
  });
  return merged.sort((a, b) => b.puntos - a.puntos
    || compareText(a.nombre, b.nombre)
    || compareText(a.id, b.id));
}

function readSavedStopDraft() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(STOP_DRAFT_STORAGE_KEY) || '{}');
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  } catch { return {}; }
}
const SIMON_PREVIEW_STEP_MS = 1_600;
const SIMON_TURN_MS = 10_000;
const SIMON_CHAIN_PREVIEW_STEP_MS = 2_200;
const SIMON_CHAIN_TURN_MS = 15_000;
const SOLO_SIMON_PREVIEW_STEP_MS = 2_000;
const SOLO_SIMON_STORAGE_KEY = 'trivia-solo-simon-v1';
const SOLO_SIMON_TURN_PAUSE_MS = 3_000;
const SOLO_SIMON_START_TURN_MS = 5_000;
const SOLO_SIMON_TURN_MS = 3_000;
const SIMON_COOLDOWN_MS = 15 * 60 * 1000;
const SIMON_MAX_REPLAYS = 3;
const CATEGORY_COLORS = {
  'Geografía': '#65b8ff',
  'Ciencia': '#c084fc',
  'Historia': '#ffb454',
  'Naturaleza': '#a9f36b',
  'Arte y libros': '#ff73b7',
  'Deportes': '#ff7185',
  'Cine y música': '#ffd166',
  'Tecnología': '#55d6be',
  'Medicina': '#ff7185',
  'Anatomía': '#ff7185',
  'Gastronomía': '#ff9c45',
  'Entretenimiento': '#ffd166',
  'Política': '#65b8ff',
  'Religión': '#c084fc',
  'Matemáticas': '#55d6be',
};
const PROFILE_AVATARS = ['initial', '🎮', '🎨', '🎲', '🎧', '🌟', '🐼', '🦊', '🐸', '🐱', '🐶', '🦄', '⚽', '🚀', '🌈', '🍀'];
const PROFILE_COLORS = [
  { label: 'Coral', value: '#ff526f' },
  { label: 'Azul claro', value: '#4caeff' },
  { label: 'Oro', value: '#ffcf32' },
  { label: 'Lima', value: '#c5ff3d' },
  { label: 'Verde', value: '#32e875' },
  { label: 'Menta', value: '#24e0b5' },
  { label: 'Turquesa', value: '#18d8d0' },
  { label: 'Cian', value: '#22ccff' },
  { label: 'Cielo', value: '#438dff' },
  { label: 'Azul', value: '#596bff' },
  { label: 'Violeta', value: '#a64dff' },
  { label: 'Púrpura', value: '#d044ff' },
  { label: 'Fucsia', value: '#ff38c7' },
  { label: 'Rosa', value: '#ff5ba8' },
  { label: 'Rojo', value: '#ff3f4f' },
  { label: 'Lavanda', value: '#cf9bff' },
];
const PROFILE_COLOR_VALUES = new Set(PROFILE_COLORS.map((color) => color.value));
const LEGACY_PROFILE_COLOR_MAP = new Map([
  ['#ff842e', '#4caeff'], ['#f2a36b', '#4caeff'], ['#d4916b', '#4caeff'],
  ['#65b8ff', '#4caeff'], ['#ff9a00', '#4caeff'], ['#ff9c45', '#4caeff'],
  ['#ff8b35', '#4caeff'], ['#ffae42', '#4caeff'],
]);

function normalizeProfileColor(value) {
  const color = String(value || '').trim().toLowerCase();
  return LEGACY_PROFILE_COLOR_MAP.get(color) || (PROFILE_COLOR_VALUES.has(color) ? color : '');
}
const BADGE_LEVELS = [
  { threshold: 10_000, label: 'Bronce I', className: 'bronze' },
  { threshold: 20_000, label: 'Bronce II', className: 'bronze' },
  { threshold: 30_000, label: 'Bronce III', className: 'bronze' },
  { threshold: 40_000, label: 'Plata I', className: 'silver' },
  { threshold: 50_000, label: 'Plata II', className: 'silver' },
  { threshold: 60_000, label: 'Plata III', className: 'silver' },
  { threshold: 70_000, label: 'Oro I', className: 'gold' },
  { threshold: 80_000, label: 'Oro II', className: 'gold' },
  { threshold: 90_000, label: 'Oro III', className: 'gold' },
  { threshold: 100_000, label: 'Super Oro', className: 'super-gold' },
];

function badgeCycleKey(timestamp) {
  const date = new Date(Number(timestamp));
  if (!Number.isFinite(date.getTime())) return '';
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

function nextBadgeCycleKey(cycle) {
  const parts = String(cycle || '').split('-');
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  if (parts.length !== 2 || !Number.isInteger(year) || String(year).length !== 4
    || !Number.isInteger(month) || month < 1 || month > 12
    || String(month).padStart(2, '0') !== parts[1]) return '';
  const next = new Date(Date.UTC(year, month, 1));
  return badgeCycleKey(next.getTime());
}

function latestDueBadgeCycle(timestamp) {
  const date = new Date(Number(timestamp));
  if (!Number.isFinite(date.getTime())) return '';
  // The current month's reset is due from day 1 onward, so opening the app
  // later in the month still applies it. Catch-up can process missed months.
  return badgeCycleKey(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

function badgeLevelForPoints(value) {
  const points = Math.max(0, Number(value) || 0);
  return BADGE_LEVELS.reduce((current, level) => points >= level.threshold ? level : current, null);
}

function updateBadgeProgress(state, entries, timestamp) {
  const cycle = badgeCycleKey(timestamp);
  if (!cycle || (state.badgeCycle && cycle < state.badgeCycle)) {
    return { badgePoints: state.badgePoints, superGoldCounts: state.superGoldCounts };
  }
  const currentPoints = state.badgePoints || {};
  let badgePoints = currentPoints;
  let superGoldCounts = state.superGoldCounts || {};
  (Array.isArray(entries) ? entries : []).forEach((entry) => {
    const addr = String(entry?.addr || '');
    const amount = Math.floor(Number(entry?.amount) || 0);
    if (!addr || amount <= 0) return;
    const aliases = Object.entries(state.profileByAddr || {})
      .filter(([linkedAddr, profileId]) => profileId === addr && linkedAddr !== addr)
      .map(([linkedAddr]) => linkedAddr);
    if (aliases.length) {
      const aliasPoints = aliases.reduce((sum, linkedAddr) => sum + (Number(badgePoints[linkedAddr]) || 0), 0);
      const aliasCounts = aliases.reduce((sum, linkedAddr) => sum + (Number(superGoldCounts[linkedAddr]) || 0), 0);
      if (aliasPoints || aliasCounts) {
        const ownerPoints = Math.max(0, Number(badgePoints[addr]) || 0);
        const mergedPoints = ownerPoints + aliasPoints;
        const mergedCount = (Number(superGoldCounts[addr]) || 0) + aliasCounts;
        if (badgePoints === currentPoints) badgePoints = { ...currentPoints };
        if (superGoldCounts === state.superGoldCounts) superGoldCounts = { ...superGoldCounts };
        badgePoints[addr] = mergedPoints;
        superGoldCounts[addr] = mergedCount || (ownerPoints < 100_000 && mergedPoints >= 100_000 ? 1 : 0);
        aliases.forEach((linkedAddr) => {
          delete badgePoints[linkedAddr];
          delete superGoldCounts[linkedAddr];
        });
      }
    }
    const previous = Math.max(0, Number(badgePoints[addr]) || 0);
    const next = previous + amount;
    if (next === previous) return;
    if (badgePoints === currentPoints) badgePoints = { ...currentPoints };
    badgePoints[addr] = next;
    if (previous < 100_000 && next >= 100_000) {
      if (superGoldCounts === state.superGoldCounts) superGoldCounts = { ...superGoldCounts };
      superGoldCounts[addr] = (Number(superGoldCounts[addr]) || 0) + 1;
    }
  });
  return { badgePoints, superGoldCounts };
}

const session = createSession({ capacity: { min: 1, max: Infinity }, joinMode: 'auto' });
const PROFILE_ID_BY_ADDRESS = new Map();
const PROFILE_HASH_BY_ID = new Map();
const ADMIN_PUBLIC_KEYS = new Map();
const ADMIN_UNLOCKED_KEYS = new Map();
const ADMIN_AUTH_NONCES = new Set();
let ACTIVE_ADMIN_AUTH_ADDR = '';
const ADMIN_LOCKOUT_MS = 10 * 60 * 1000;
const ADMIN_MAX_ATTEMPTS = 3;
const ADMIN_SECRET_MIN_LENGTH = 8;
const ADMIN_SECRET_MAX_LENGTH = 96;

function accountIdFromName(name) {
  return `perfil:${normalizeProfileName(name)}`;
}

function findProfileByName(profiles, name) {
  const key = normalizeProfileName(name);
  if (!key) return null;
  const canonicalId = accountIdFromName(name);
  const canonical = profiles?.[canonicalId];
  // The canonical profile ID is derived from the normalized login name. Prefer
  // that stable key even if the visible profile name was edited or migrated.
  if (canonical) return { profileId: canonicalId, profile: canonical };
  const matches = Object.entries(profiles || {}).filter(([, profile]) => normalizeProfileName(profile?.name) === key);
  return matches.length === 1 ? { profileId: matches[0][0], profile: matches[0][1] } : null;
}

// Queue shared updates while WebXDC assigns identity or temporarily throttles sends.
// The queue is drained in order and retried in the background every two seconds.
const sendUpdateDirect = session.send.bind(session);
const pendingSessionSends = [];
let pendingSessionSendTimer = null;
let offlineLocalSessionActive = false;

function schedulePendingSessionSends() {
  if (pendingSessionSendTimer || !pendingSessionSends.length) return;
  pendingSessionSendTimer = window.setTimeout(flushPendingSessionSends, 2_000);
}

function flushPendingSessionSends() {
  pendingSessionSendTimer = null;
  if (!pendingSessionSends.length) return;
  if (!window.webxdc || !window.webxdc.selfAddr) {
    schedulePendingSessionSends();
    return;
  }
  const pending = pendingSessionSends[0];
  const payload = String(pending.payload?.type || '').startsWith('simon')
    ? { ...pending.payload, roomId: pending.payload.roomId || SIMON_ROOM_ID, action: pending.payload.type, sender: window.webxdc.selfAddr }
    : pending.payload;
  try {
    sendUpdateDirect(payload, pending.opts);
    pendingSessionSends.shift();
  } catch {
    // Leave the update queued; this also covers the host's temporary send throttle.
  }
  schedulePendingSessionSends();
}

session.send = (payload, opts) => {
  if (offlineLocalSessionActive) return undefined;
  const senderAddr = window.webxdc?.selfAddr || session.selfAddr || '';
  const profileId = PROFILE_ID_BY_ADDRESS.get(senderAddr);
  const appPayload = profileId && !['playerProfileCreate', 'playerProfileLogin', 'adminBootstrap'].includes(payload?.type)
    ? { ...payload, profileId }
    : payload;
  const sharedPayload = String(appPayload?.type || '').startsWith('simon')
    ? {
      ...appPayload,
      roomId: appPayload.roomId || SIMON_ROOM_ID,
      action: appPayload.type,
      sender: senderAddr,
    }
    : appPayload;
  // navigator.onLine is unreliable in embedded WebViews. Let WebXDC decide
  // whether an update can be sent; failures are queued and retried below.
  if (!window.webxdc || !window.webxdc.selfAddr || pendingSessionSends.length) {
    pendingSessionSends.push({ payload: sharedPayload, opts });
    schedulePendingSessionSends();
    return undefined;
  }
  try { return sendUpdateDirect(sharedPayload, opts); }
  catch {
    pendingSessionSends.push({ payload: sharedPayload, opts });
    schedulePendingSessionSends();
    return undefined;
  }
};

// Banco base curado; cada pregunta recibe 100 redacciones distintas.
// El mazo se genera de forma determinista e igual en todos los clientes.
const BASE_QUESTIONS = [
  { c: 'Geografía', q: '¿Cuál es la capital de Francia?', a: 'París', aliases: ['Paris'], h: ['Es una ciudad europea atravesada por el Sena.', 'Su nombre empieza por P.', 'Es famosa por la Torre Eiffel.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Japón?', a: 'Tokio', aliases: ['Tokyo'], h: ['Es una gran ciudad de Asia oriental.', 'Su nombre empieza por T.', 'En inglés suele escribirse Tokyo.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Egipto?', a: 'El Cairo', aliases: ['Cairo'], h: ['Está junto al río Nilo.', 'Es una de las ciudades más grandes de África.', 'Su nombre empieza por C.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Australia?', a: 'Canberra', h: ['No es Sídney ni Melbourne.', 'Está en el Territorio de la Capital Australiana.', 'Empieza por C y termina en A.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Canadá?', a: 'Ottawa', h: ['Está en la provincia de Ontario.', 'No es Toronto ni Montreal.', 'Empieza y termina con una vocal.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Brasil?', a: 'Brasilia', aliases: ['Brasília'], h: ['Es una ciudad planificada en el interior del país.', 'Su nombre comienza igual que el del país.', 'Se escribe Brasilia.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Argentina?', a: 'Buenos Aires', h: ['Es una gran ciudad portuaria.', 'Su nombre tiene dos palabras.', 'La segunda palabra es Aires.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Italia?', a: 'Roma', aliases: ['Rome'], h: ['Fue el centro de un antiguo imperio.', 'Es conocida como la Ciudad Eterna.', 'Tiene cuatro letras.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de España?', a: 'Madrid', h: ['Está en el centro de la península ibérica.', 'Allí se encuentra el Museo del Prado.', 'Empieza por M.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Portugal?', a: 'Lisboa', aliases: ['Lisbon'], h: ['Está junto al océano Atlántico.', 'Es conocida por sus tranvías amarillos.', 'Empieza por L.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Kenia?', a: 'Nairobi', h: ['Está en África oriental.', 'Su nombre empieza por N.', 'Tiene siete letras.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Perú?', a: 'Lima', h: ['Es una ciudad costera de Sudamérica.', 'Su nombre también puede referirse a un cítrico.', 'Tiene cuatro letras.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Grecia?', a: 'Atenas', aliases: ['Athens'], h: ['Está vinculada a la antigua democracia.', 'Su nombre empieza por A.', 'Allí está el Partenón.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Corea del Sur?', a: 'Seúl', aliases: ['Seul', 'Seoul'], h: ['Es una metrópolis de Asia oriental.', 'Su nombre empieza por S.', 'En inglés suele escribirse Seoul.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Islandia?', a: 'Reikiavik', aliases: ['Reykjavik', 'Reykjavík'], h: ['Es la capital más septentrional de un estado soberano.', 'Está en una isla del Atlántico norte.', 'En inglés se escribe Reykjavik.'] },

  { c: 'Ciencia', q: '¿Qué fórmula química representa el agua?', a: 'H2O', aliases: ['H₂O'], h: ['Está formada por dos elementos.', 'Cada molécula tiene dos átomos de hidrógeno.', 'Su fórmula tiene una H, un 2 y una O.'] },
  { c: 'Ciencia', q: '¿Cómo se llama el satélite natural de la Tierra?', a: 'Luna', aliases: ['La Luna'], h: ['Es visible en el cielo nocturno.', 'Sus fases cambian durante el mes.', 'Su nombre empieza por L.'] },
  { c: 'Ciencia', q: '¿Qué planeta es conocido como el planeta rojo?', a: 'Marte', h: ['Es el cuarto planeta desde el Sol.', 'Su color se debe a óxidos de hierro.', 'Empieza por M.'] },
  { c: 'Ciencia', q: '¿Cuál es el planeta más grande del sistema solar?', a: 'Júpiter', aliases: ['Jupiter'], h: ['Es un gigante gaseoso.', 'Tiene la Gran Mancha Roja.', 'Su nombre empieza por J.'] },
  { c: 'Ciencia', q: '¿Qué tipo de astro es el Sol?', a: 'Una estrella', aliases: ['Estrella'], h: ['Produce luz y calor propios.', 'Está en el centro de nuestro sistema planetario.', 'No es un planeta: es una estrella.'] },
  { c: 'Ciencia', q: '¿A qué temperatura hierve el agua al nivel del mar, en grados Celsius?', a: '100', aliases: ['100 grados', '100 °C', '100 c'], h: ['Es una cifra redonda.', 'En Fahrenheit equivale a 212 grados.', 'Es cien grados Celsius.'] },
  { c: 'Ciencia', q: '¿Cuál es el símbolo químico del oro?', a: 'Au', h: ['Proviene del nombre latino aurum.', 'Tiene dos letras.', 'Empieza por A.'] },
  { c: 'Ciencia', q: '¿Cuántos huesos tiene aproximadamente el esqueleto de una persona adulta?', a: '206', aliases: ['doscientos seis'], h: ['Es un poco más de doscientos.', 'Al nacer hay más, pues algunos huesos se fusionan.', 'La cifra empieza por 2 y termina en 6.'] },
  { c: 'Ciencia', q: '¿Qué órgano bombea la sangre por el cuerpo?', a: 'El corazón', aliases: ['Corazón', 'Corazon'], h: ['Es un órgano muscular.', 'Late día y noche.', 'Su nombre empieza por C.'] },
  { c: 'Ciencia', q: '¿Cuál es la unidad de fuerza del Sistema Internacional?', a: 'Newton', aliases: ['El newton', 'N'], h: ['Lleva el apellido de un científico.', 'Su símbolo es N.', 'Empieza por N.'] },
  { c: 'Ciencia', q: '¿Cuál es el número atómico del oxígeno?', a: '8', aliases: ['Ocho'], h: ['Es menor que diez.', 'El oxígeno tiene ese número de protones.', 'Es el número ocho.'] },
  { c: 'Ciencia', q: '¿Qué significan las siglas ADN?', a: 'Ácido desoxirribonucleico', aliases: ['Acido desoxirribonucleico'], h: ['Es una molécula que contiene información genética.', 'La primera palabra es ácido.', 'Sus iniciales son A, D y N.'] },
  { c: 'Ciencia', q: '¿Aproximadamente a cuántos kilómetros por segundo viaja la luz en el vacío?', a: '300000 km/s', aliases: ['300000 kilómetros por segundo', '300000', '300 mil km/s'], h: ['Es una cifra aproximada.', 'Es casi trescientos mil kilómetros cada segundo.', 'Empieza por 300.'] },
  { c: 'Ciencia', q: '¿Cómo se llama el proceso por el que las plantas usan luz para producir alimento?', a: 'Fotosíntesis', aliases: ['La fotosintesis', 'Fotosintesis'], h: ['Necesita luz solar.', 'Intervienen agua y dióxido de carbono.', 'Empieza por foto.'] },
  { c: 'Ciencia', q: '¿Cuál es la unidad básica de corriente eléctrica?', a: 'Amperio', aliases: ['Ampere', 'A'], h: ['Su símbolo es A.', 'Lleva el apellido de André-Marie Ampère.', 'Empieza por A.'] },

  { c: 'Historia', q: '¿En qué año llegó la expedición de Cristóbal Colón a las islas del Caribe?', a: '1492', aliases: ['mil cuatrocientos noventa y dos'], h: ['Fue a finales del siglo XV.', 'El año termina en 92.', 'Empieza por 14.'] },
  { c: 'Historia', q: '¿En qué año comenzó la Revolución francesa?', a: '1789', h: ['Ocurrió en el siglo XVIII.', 'El año termina en 89.', 'Empieza por 17.'] },
  { c: 'Historia', q: '¿En qué año cayó el Imperio romano de Occidente?', a: '476', aliases: ['476 después de cristo'], h: ['Ocurrió en el siglo V.', 'Es un año anterior al 500.', 'Empieza por 4.'] },
  { c: 'Historia', q: '¿En qué año terminó la Segunda Guerra Mundial?', a: '1945', h: ['Terminó a mediados del siglo XX.', 'Fue el año en que acabó el conflicto en el Pacífico.', 'Empieza por 19 y acaba en 45.'] },
  { c: 'Historia', q: '¿En qué año se aprobó la Declaración de Independencia de Estados Unidos?', a: '1776', h: ['Ocurrió en el siglo XVIII.', 'Se celebra como año fundacional en Estados Unidos.', 'Empieza por 17 y termina en 76.'] },
  { c: 'Historia', q: '¿Qué impresor europeo se asocia con la imprenta de tipos móviles del siglo XV?', a: 'Johannes Gutenberg', aliases: ['Gutenberg'], h: ['Trabajó en la ciudad alemana de Maguncia.', 'Su apellido empieza por G.', 'Se le conoce por su apellido: Gutenberg.'] },
  { c: 'Historia', q: '¿Quién fue el primer ser humano en pisar la Luna?', a: 'Neil Armstrong', aliases: ['Armstrong'], h: ['La misión fue el Apolo 11.', 'Era astronauta estadounidense.', 'Su apellido empieza por A.'] },
  { c: 'Historia', q: '¿En qué año cayó el Muro de Berlín?', a: '1989', h: ['Ocurrió al final de la década de 1980.', 'Fue un año antes de 1990.', 'Termina en 89.'] },
  { c: 'Historia', q: '¿En qué año aprobó Nueva Zelanda el sufragio femenino nacional?', a: '1893', h: ['Fue en el siglo XIX.', 'Ocurrió antes de 1900.', 'Empieza por 18 y termina en 93.'] },
  { c: 'Historia', q: '¿Cómo se llamaba la antigua capital del Imperio azteca?', a: 'Tenochtitlan', aliases: ['Tenochtitlán'], h: ['Estaba en el lugar de la actual Ciudad de México.', 'Era una ciudad construida sobre un lago.', 'Empieza por Teno.'] },
  { c: 'Historia', q: '¿Qué civilización construyó Machu Picchu?', a: 'Los incas', aliases: ['Inca', 'Incas'], h: ['Se desarrolló en los Andes.', 'Su imperio tuvo como centro Cuzco.', 'La respuesta es el pueblo inca.'] },
  { c: 'Historia', q: '¿Qué emperador mogol mandó construir el Taj Mahal?', a: 'Shah Jahan', aliases: ['Shahjahan'], h: ['El monumento está en Agra, India.', 'Lo encargó en memoria de Mumtaz Mahal.', 'Su nombre empieza por Shah.'] },

  { c: 'Naturaleza', q: '¿Cuál es el animal más grande que vive actualmente en la Tierra?', a: 'La ballena azul', aliases: ['Ballena azul'], h: ['Es un mamífero marino.', 'Puede superar los 25 metros de longitud.', 'Su nombre incluye un color.'] },
  { c: 'Naturaleza', q: '¿Cuál es el animal terrestre más alto?', a: 'La jirafa', aliases: ['Jirafa'], h: ['Vive en África.', 'Tiene un cuello muy largo.', 'Empieza por J.'] },
  { c: 'Naturaleza', q: '¿Cuál es el animal terrestre más veloz en carreras cortas?', a: 'El guepardo', aliases: ['Guepardo', 'Chita', 'Cheetah'], h: ['Es un felino africano.', 'Puede acelerar a gran velocidad.', 'También se le llama chita.'] },
  { c: 'Naturaleza', q: '¿Cuántos corazones tiene un pulpo?', a: '3', aliases: ['Tres'], h: ['Tiene más de uno.', 'Dos bombean sangre a las branquias.', 'La respuesta es tres.'] },
  { c: 'Naturaleza', q: '¿A qué clase de animales pertenecen los pingüinos?', a: 'A las aves', aliases: ['Aves', 'Ave'], h: ['Tienen plumas y ponen huevos.', 'No vuelan, pero son excelentes nadadores.', 'Son aves.'] },
  { c: 'Naturaleza', q: '¿A qué familia de plantas pertenece el bambú?', a: 'A las gramíneas', aliases: ['Gramíneas', 'Poaceae', 'Al pasto', 'Al césped'], h: ['Es una planta de tallos leñosos.', 'Está emparentado con los cereales.', 'Pertenece a la familia de las gramíneas.'] },
  { c: 'Naturaleza', q: '¿De qué se alimentan principalmente los koalas?', a: 'De hojas de eucalipto', aliases: ['Eucalipto', 'Hojas de eucalipto'], h: ['Viven en Australia.', 'Su dieta es muy especializada.', 'Comen hojas de eucalipto.'] },
  { c: 'Naturaleza', q: '¿Qué producen las abejas a partir del néctar?', a: 'Miel', aliases: ['La miel'], h: ['Es un alimento dulce.', 'Las abejas lo almacenan en el panal.', 'Empieza por M.'] },
  { c: 'Naturaleza', q: '¿Qué almacenan principalmente los camellos en sus jorobas?', a: 'Grasa', aliases: ['Reservas de grasa'], h: ['No es agua, aunque sea un mito común.', 'Les sirve como reserva de energía.', 'Es una sustancia corporal grasa.'] },
  { c: 'Naturaleza', q: '¿Qué ave puede volar hacia atrás?', a: 'El colibrí', aliases: ['Colibrí', 'Colibri'], h: ['Es un ave pequeña que liba néctar.', 'Puede mantenerse suspendida en el aire.', 'Su nombre empieza por C.'] },
  { c: 'Naturaleza', q: '¿Qué gas absorben principalmente las plantas durante la fotosíntesis?', a: 'Dióxido de carbono', aliases: ['CO2', 'CO₂', 'Gas carbónico'], h: ['Su fórmula es CO₂.', 'Contiene carbono y oxígeno.', 'También se abrevia CO2.'] },
  { c: 'Naturaleza', q: '¿A qué grupo de animales pertenece una araña?', a: 'A los arácnidos', aliases: ['Arácnido', 'Aracnido', 'Arácnidos', 'Aracnidos'], h: ['Tiene ocho patas.', 'No es un insecto.', 'Pertenece al grupo de los arácnidos.'] },

  { c: 'Arte y libros', q: '¿Quién pintó la Mona Lisa?', a: 'Leonardo da Vinci', aliases: ['Leonardo', 'Da Vinci'], h: ['Fue un artista del Renacimiento italiano.', 'También fue inventor y científico.', 'Su nombre empieza por Leonardo.'] },
  { c: 'Arte y libros', q: '¿Quién escribió Don Quijote de la Mancha?', a: 'Miguel de Cervantes', aliases: ['Cervantes', 'Miguel Cervantes'], h: ['Fue un escritor español.', 'Su apellido empieza por C.', 'Su apellido es Cervantes.'] },
  { c: 'Arte y libros', q: '¿Qué dramaturgo escribió Romeo y Julieta?', a: 'William Shakespeare', aliases: ['Shakespeare', 'William Shakespear'], h: ['Fue un autor inglés.', 'También escribió Hamlet.', 'Su apellido empieza por S.'] },
  { c: 'Arte y libros', q: '¿Quién escribió la novela 1984?', a: 'George Orwell', aliases: ['Orwell'], h: ['Fue un escritor británico.', 'También escribió Rebelión en la granja.', 'Su apellido empieza por O.'] },
  { c: 'Arte y libros', q: '¿Quién escribió El principito?', a: 'Antoine de Saint-Exupéry', aliases: ['Antoine de Saint Exupery', 'Saint-Exupéry', 'Saint Exupery'], h: ['El autor también fue aviador.', 'Era francés.', 'Su apellido compuesto empieza por Saint.'] },
  { c: 'Arte y libros', q: '¿Quién pintó el Guernica?', a: 'Pablo Picasso', aliases: ['Picasso'], h: ['Fue un artista español.', 'La obra representa el horror de la guerra.', 'Su apellido empieza por P.'] },
  { c: 'Arte y libros', q: '¿Qué escultor creó la obra El pensador?', a: 'Auguste Rodin', aliases: ['Rodin'], h: ['Fue un escultor francés.', 'Su apellido tiene cinco letras.', 'Su apellido es Rodin.'] },
  { c: 'Arte y libros', q: '¿Quién pintó La noche estrellada?', a: 'Vincent van Gogh', aliases: ['Van Gogh', 'Vincent Van Gogh'], h: ['Fue un pintor neerlandés.', 'También pintó numerosos autorretratos.', 'Su apellido empieza por Van.'] },
  { c: 'Arte y libros', q: '¿Quién escribió los libros de Harry Potter?', a: 'J. K. Rowling', aliases: ['JK Rowling', 'Joanne Rowling', 'Rowling'], h: ['Es una autora británica.', 'Sus iniciales son J. K.', 'Su apellido es Rowling.'] },
  { c: 'Arte y libros', q: '¿Quién escribió Moby-Dick?', a: 'Herman Melville', aliases: ['Melville'], h: ['La novela trata de una gran ballena blanca.', 'Su autor fue estadounidense.', 'Su apellido empieza por M.'] },
  { c: 'Arte y libros', q: '¿A qué poeta se atribuye tradicionalmente La Odisea?', a: 'Homero', aliases: ['Homer'], h: ['Es una obra de la antigua Grecia.', 'El poeta también se asocia con La Ilíada.', 'Su nombre empieza por H.'] },
  { c: 'Arte y libros', q: '¿Quién compuso la Novena Sinfonía, que incluye la Oda a la alegría?', a: 'Ludwig van Beethoven', aliases: ['Beethoven'], h: ['Fue un compositor alemán.', 'Siguió componiendo incluso cuando perdió la audición.', 'Su apellido empieza por B.'] },

  { c: 'Deportes', q: '¿Cuántos jugadores de cada equipo juegan en el campo en un partido de fútbol?', a: '11', aliases: ['Once'], h: ['Es más de diez.', 'El portero cuenta como jugador.', 'La respuesta es once.'] },
  { c: 'Deportes', q: '¿Cuántos jugadores por equipo hay en la cancha de baloncesto?', a: '5', aliases: ['Cinco'], h: ['Cada equipo tiene menos de seis en cancha.', 'Se cuenta también al base y al pívot.', 'La respuesta es cinco.'] },
  { c: 'Deportes', q: '¿Sobre qué superficie se juega tradicionalmente Wimbledon?', a: 'Hierba', aliases: ['Césped', 'Cesped', 'Pasto', 'Grass'], h: ['Es una superficie natural de color verde.', 'Es distinta a la arcilla roja.', 'Se juega sobre hierba.'] },
  { c: 'Deportes', q: '¿Cuántos anillos tiene el símbolo olímpico?', a: '5', aliases: ['Cinco'], h: ['Son de varios colores entrelazados.', 'Representan la unión de los continentes.', 'La respuesta es cinco.'] },
  { c: 'Deportes', q: '¿Cuántos kilómetros mide una maratón oficial?', a: '42.195 km', aliases: ['42,195 km', '42.195 kilómetros', '42,195 kilómetros', '42195 km', '42 km'], h: ['La distancia es un poco más de 42 kilómetros.', 'En metros son 42.195.', 'La cifra exacta es 42,195 km.'] },
  { c: 'Deportes', q: '¿Cada cuántos años se celebra normalmente la Copa Mundial masculina de fútbol?', a: '4 años', aliases: ['Cuatro años', '4'], h: ['No se celebra todos los años.', 'Entre dos ediciones hay cuatro veranos.', 'La respuesta es cada cuatro años.'] },
  { c: 'Deportes', q: '¿De qué país es el velocista Usain Bolt?', a: 'Jamaica', h: ['Es una isla del Caribe.', 'Su bandera tiene una cruz diagonal amarilla.', 'Empieza por J.'] },
  { c: 'Deportes', q: '¿Cómo se llama el proyectil ligero que se golpea en bádminton?', a: 'Volante', aliases: ['Pluma', 'Shuttlecock', 'Gallito'], h: ['No es una pelota redonda.', 'Suele tener una base de corcho y plumas.', 'En español también se llama volante.'] },
  { c: 'Deportes', q: '¿En qué deporte se compite en el Tour de France?', a: 'Ciclismo', aliases: ['Ciclismo en ruta', 'Bicicleta'], h: ['Es una carrera por etapas.', 'Los participantes usan bicicleta.', 'Es ciclismo.'] },
  { c: 'Deportes', q: '¿En qué país se originó el judo?', a: 'Japón', aliases: ['Japon'], h: ['Está en Asia oriental.', 'El arte marcial fue creado por Jigorō Kanō.', 'Empieza por J.'] },
  { c: 'Deportes', q: 'En tenis, ¿qué significa la palabra inglesa love para el marcador?', a: 'Cero', aliases: ['0'], h: ['No es una ventaja ni un empate.', 'Indica que el jugador no ha ganado puntos en ese juego.', 'Es el número cero.'] },
  { c: 'Deportes', q: '¿Cuántos jugadores por equipo están en la cancha en voleibol?', a: '6', aliases: ['Seis'], h: ['Cada lado tiene menos de siete.', 'El líbero cuenta mientras está en cancha.', 'La respuesta es seis.'] },

  { c: 'Cine y música', q: '¿Quién dirigió la película original Star Wars de 1977?', a: 'George Lucas', aliases: ['Lucas'], h: ['También creó la saga Indiana Jones.', 'Es un cineasta estadounidense.', 'Su apellido es Lucas.'] },
  { c: 'Cine y música', q: '¿Quién dirigió la película Titanic de 1997?', a: 'James Cameron', aliases: ['Cameron'], h: ['También dirigió Avatar.', 'Su nombre empieza por James.', 'Su apellido es Cameron.'] },
  { c: 'Cine y música', q: '¿Quién dirigió la película Tiburón?', a: 'Steven Spielberg', aliases: ['Spielberg'], h: ['También dirigió E. T. y Jurassic Park.', 'Es un director estadounidense.', 'Su apellido empieza por S.'] },
  { c: 'Cine y música', q: '¿Quién dirigió la película El padrino?', a: 'Francis Ford Coppola', aliases: ['Francis Coppola', 'Coppola'], h: ['La película está basada en una novela de Mario Puzo.', 'El director tiene un apellido italiano.', 'Su apellido es Coppola.'] },
  { c: 'Cine y música', q: '¿Quién fue el cantante principal de Queen?', a: 'Freddie Mercury', aliases: ['Mercury'], h: ['Nació en Zanzíbar y fue parte de una banda británica.', 'Cantó Bohemian Rhapsody.', 'Su apellido artístico es Mercury.'] },
  { c: 'Cine y música', q: '¿En qué ciudad se formó originalmente el grupo The Beatles?', a: 'Liverpool', h: ['Es una ciudad del noroeste de Inglaterra.', 'Es famosa por su puerto y sus clubes musicales.', 'Empieza por L.'] },
  { c: 'Cine y música', q: '¿Qué artista publicó el álbum Thriller?', a: 'Michael Jackson', aliases: ['Jackson'], h: ['Fue conocido como el Rey del Pop.', 'El álbum incluye una canción homónima.', 'Su apellido es Jackson.'] },
  { c: 'Cine y música', q: '¿En qué ciudad nació Wolfgang Amadeus Mozart?', a: 'Salzburgo', aliases: ['Salzburg'], h: ['Es una ciudad de Austria.', 'Está cerca de los Alpes.', 'En alemán se escribe Salzburg.'] },
  { c: 'Cine y música', q: '¿Quién inventó el saxofón?', a: 'Adolphe Sax', aliases: ['Sax', 'Adolphe'], h: ['Fue un fabricante de instrumentos belga.', 'El instrumento lleva su apellido.', 'Su apellido es Sax.'] },
  { c: 'Cine y música', q: '¿Cómo se llaman popularmente los premios de la Academia de Hollywood?', a: 'Los Óscar', aliases: ['Oscar', 'Oscars', 'Premios Oscar', 'Premios Óscar'], h: ['Son premios de cine.', 'Su estatuilla dorada es muy reconocible.', 'Su nombre empieza por O.'] },
  { c: 'Cine y música', q: '¿En qué año se estrenó la primera película Toy Story?', a: '1995', h: ['Se estrenó en la década de 1990.', 'Fue el primer largometraje de Pixar.', 'El año termina en 95.'] },
  { c: 'Cine y música', q: '¿Cómo se llama el león protagonista de El rey león?', a: 'Simba', h: ['Es hijo de Mufasa.', 'Su historia ocurre en la sabana.', 'Su nombre empieza por S.'] },

  { c: 'Tecnología', q: '¿Quién es conocido por inventar la World Wide Web?', a: 'Tim Berners-Lee', aliases: ['Tim Berners Lee', 'Berners-Lee', 'Berners Lee'], h: ['Es un científico informático británico.', 'Propuso la Web en 1989.', 'Su apellido compuesto empieza por Berners.'] },
  { c: 'Tecnología', q: '¿Qué dos dígitos utiliza el sistema binario?', a: '0 y 1', aliases: ['01', 'Cero y uno', '0 1'], h: ['Solo usa dos símbolos.', 'Uno de ellos representa ausencia.', 'Son cero y uno.'] },
  { c: 'Tecnología', q: '¿Qué significan las siglas CPU en informática?', a: 'Unidad central de procesamiento', aliases: ['Central processing unit', 'Procesador'], h: ['Es una parte fundamental del ordenador.', 'Se conoce también como procesador.', 'Las siglas desarrollan las palabras unidad central de procesamiento.'] },
  { c: 'Tecnología', q: '¿En qué año se lanzó el primer iPhone?', a: '2007', h: ['Ocurrió en la primera década del siglo XXI.', 'Fue presentado por Steve Jobs.', 'Empieza por 20 y termina en 07.'] },
  { c: 'Tecnología', q: '¿Quién creó originalmente el núcleo de Linux?', a: 'Linus Torvalds', aliases: ['Torvalds'], h: ['Es un ingeniero de software finlandés.', 'Su nombre empieza por Linus.', 'Su apellido es Torvalds.'] },
  { c: 'Tecnología', q: '¿Qué significan las siglas QR?', a: 'Quick Response', aliases: ['Respuesta rápida'], h: ['El término viene del inglés.', 'Describe un código que se lee rápidamente.', 'Las palabras empiezan por Quick y Response.'] },
  { c: 'Tecnología', q: '¿Qué significan las siglas GPS?', a: 'Sistema de Posicionamiento Global', aliases: ['Global Positioning System', 'Sistema de posicionamiento global'], h: ['Se usa para navegación y ubicación.', 'La frase contiene las palabras posicionamiento y global.', 'En inglés es Global Positioning System.'] },
  { c: 'Tecnología', q: '¿Qué significan las siglas USB?', a: 'Bus serie universal', aliases: ['Universal Serial Bus'], h: ['Es un estándar muy usado para conectar dispositivos.', 'Su nombre original está en inglés.', 'En inglés significa Universal Serial Bus.'] },
  { c: 'Tecnología', q: '¿Qué significan las siglas HTML?', a: 'Lenguaje de marcado de hipertexto', aliases: ['HyperText Markup Language', 'Lenguaje de marcado hipertexto'], h: ['Se usa para estructurar páginas web.', 'La palabra central es marcado.', 'En inglés empieza por HyperText.'] },
  { c: 'Tecnología', q: '¿Qué lenguaje se usa habitualmente para dar interactividad a páginas web?', a: 'JavaScript', aliases: ['Javascript', 'JS'], h: ['Se ejecuta habitualmente en navegadores.', 'A menudo acompaña a HTML y CSS.', 'Su nombre combina Java y Script.'] },

  { c: 'Medicina', q: '¿Qué órgano produce la insulina?', a: 'El páncreas', aliases: ['Páncreas', 'Pancreas'], h: ['Es parte del sistema digestivo.', 'También produce enzimas digestivas.', 'Empieza por P.'] },
  { c: 'Medicina', q: '¿En qué estructuras de los pulmones ocurre principalmente el intercambio de oxígeno y dióxido de carbono?', a: 'Alvéolos', aliases: ['Los alvéolos', 'Alveolos'], h: ['Son diminutos sacos de aire.', 'Están al final de los bronquiolos.', 'La palabra empieza por alv.'] },
  { c: 'Medicina', q: '¿Qué proteína de los glóbulos rojos transporta oxígeno?', a: 'Hemoglobina', h: ['Contiene hierro.', 'Da a la sangre su color rojo.', 'Empieza por H.'] },
  { c: 'Medicina', q: '¿Qué sistema del cuerpo ayuda a reconocer y combatir infecciones?', a: 'El sistema inmunitario', aliases: ['Sistema inmune', 'Sistema inmunológico'], h: ['Incluye células de defensa.', 'Responde ante muchos microorganismos.', 'Su nombre empieza por inmuno.'] },
  { c: 'Medicina', q: '¿Contra qué tipo de microorganismos actúan los antibióticos?', a: 'Bacterias', aliases: ['Las bacterias', 'Infecciones bacterianas'], h: ['No son eficaces contra los virus.', 'Algunos causan infecciones tratables con estos fármacos.', 'Empieza por B.'] },
  { c: 'Medicina', q: '¿Qué rama de la medicina se especializa en el corazón y el sistema circulatorio?', a: 'Cardiología', aliases: ['La cardiología'], h: ['Su nombre deriva de una palabra relacionada con el corazón.', 'Sus especialistas atienden enfermedades cardíacas.', 'Empieza por C.'] },
  { c: 'Medicina', q: '¿Qué rama de la medicina se ocupa de la piel?', a: 'Dermatología', aliases: ['La dermatología'], h: ['También trata el cabello y las uñas.', 'Sus especialistas son dermatólogos.', 'Empieza por D.'] },
  { c: 'Medicina', q: '¿Qué rama de la medicina se ocupa de los ojos y la visión?', a: 'Oftalmología', aliases: ['La oftalmología'], h: ['Sus especialistas revisan la vista.', 'Se relaciona con la salud ocular.', 'Empieza por O.'] },
  { c: 'Medicina', q: '¿Qué vitamina puede producir la piel al exponerse a la luz solar?', a: 'Vitamina D', aliases: ['La vitamina D', 'D'], h: ['También está presente en algunos alimentos.', 'Contribuye a la salud de los huesos.', 'Su nombre lleva una letra.'] },
  { c: 'Medicina', q: '¿Qué aparato médico se utiliza para medir la temperatura corporal?', a: 'Termómetro', aliases: ['Un termómetro', 'Termometro'], h: ['Se usa en casa y en centros de salud.', 'La escala puede mostrar grados Celsius.', 'Empieza por T.'] },

  { c: 'Entretenimiento', q: '¿Quién creó el personaje de videojuegos Mario para Nintendo?', a: 'Shigeru Miyamoto', aliases: ['Miyamoto'], h: ['Es un diseñador japonés de videojuegos.', 'También participó en la creación de Donkey Kong.', 'Su apellido empieza por M.'] },
  { c: 'Entretenimiento', q: '¿Quién creó originalmente el videojuego Tetris?', a: 'Alexey Pajitnov', aliases: ['Alexei Pajitnov', 'Pajitnov'], h: ['Es un diseñador de videojuegos nacido en la Unión Soviética.', 'El juego consiste en encajar piezas geométricas.', 'Su apellido empieza por P.'] },
  { c: 'Entretenimiento', q: '¿Quién diseñó el personaje Pac-Man?', a: 'Toru Iwatani', aliases: ['Iwatani'], h: ['Es un diseñador japonés de videojuegos.', 'El personaje amarillo apareció en un videojuego arcade.', 'Su apellido empieza por I.'] },
  { c: 'Entretenimiento', q: '¿Qué director japonés dirigió la película animada El viaje de Chihiro?', a: 'Hayao Miyazaki', aliases: ['Miyazaki'], h: ['Es uno de los fundadores de Studio Ghibli.', 'La película ganó un Óscar.', 'Su apellido empieza por M.'] },
  { c: 'Entretenimiento', q: '¿Quién creó la serie animada Los Simpson?', a: 'Matt Groening', aliases: ['Groening'], h: ['La familia protagonista vive en Springfield.', 'El creador también ideó Futurama.', 'Su apellido empieza por G.'] },
  { c: 'Entretenimiento', q: '¿Qué director surcoreano dirigió la película Parásitos?', a: 'Bong Joon-ho', aliases: ['Bong Joon Ho', 'Bong'], h: ['La película ganó el Óscar a mejor película.', 'Es una obra de Corea del Sur.', 'Su apellido empieza por B.'] },
  { c: 'Entretenimiento', q: '¿En qué país se formó el grupo musical BTS?', a: 'Corea del Sur', aliases: ['Surcorea'], h: ['Es un país de Asia oriental.', 'Su capital es Seúl.', 'Su nombre contiene la palabra Corea.'] },
  { c: 'Entretenimiento', q: '¿Cómo se llama el protagonista de la serie de manga y anime One Piece?', a: 'Monkey D. Luffy', aliases: ['Luffy'], h: ['Sueña con convertirse en el Rey de los Piratas.', 'Su apodo está relacionado con un sombrero de paja.', 'Su nombre termina en Luffy.'] },
  { c: 'Entretenimiento', q: '¿Qué instrumento de cuerda es especialmente asociado con el flamenco?', a: 'La guitarra', aliases: ['Guitarra'], h: ['Se toca pulsando sus cuerdas.', 'Puede ser acústico o eléctrico.', 'Empieza por G.'] },
  { c: 'Entretenimiento', q: '¿Cómo se llama el premio cinematográfico más famoso de la Academia de Hollywood?', a: 'Óscar', aliases: ['Oscar', 'Premio Óscar', 'Premio Oscar'], h: ['Es una estatuilla dorada.', 'Se entrega en una ceremonia anual.', 'Empieza por O.'] },

  { c: 'Política', q: '¿Qué poder del Estado suele debatir y aprobar las leyes?', a: 'El poder legislativo', aliases: ['Poder legislativo', 'La legislatura'], h: ['Puede estar formado por un parlamento o congreso.', 'Sus integrantes suelen llamarse legisladores.', 'Empieza por L.'] },
  { c: 'Política', q: '¿Qué poder del Estado suele ejecutar las leyes y administrar el gobierno?', a: 'El poder ejecutivo', aliases: ['Poder ejecutivo'], h: ['Incluye al gobierno y sus ministerios.', 'Se ocupa de la administración pública.', 'Empieza por E.'] },
  { c: 'Política', q: '¿Cómo se llama la votación en la que la ciudadanía decide directamente sobre una propuesta?', a: 'Referéndum', aliases: ['Referendo', 'Referendum'], h: ['Es una forma de consulta popular.', 'La respuesta se expresa mediante votos.', 'Empieza por R.'] },
  { c: 'Política', q: '¿Cómo se llama el documento fundamental que establece la organización y las normas básicas de un Estado?', a: 'La constitución', aliases: ['Constitución', 'Constitucion'], h: ['Suele definir instituciones y derechos.', 'Su nombre empieza por C.', 'Es la ley fundamental de un país.'] },
  { c: 'Política', q: '¿En qué ciudad está la sede principal de las Naciones Unidas?', a: 'Nueva York', aliases: ['New York', 'Nueva York City'], h: ['Es una ciudad de Estados Unidos.', 'La sede está junto al East River.', 'Su nombre tiene dos palabras.'] },
  { c: 'Política', q: '¿Cuántos miembros permanentes tiene el Consejo de Seguridad de las Naciones Unidas?', a: '5', aliases: ['Cinco'], h: ['Son menos de seis.', 'Tienen derecho de veto.', 'La respuesta es cinco.'] },
  { c: 'Política', q: '¿Cómo se llama el parlamento nacional de Japón?', a: 'La Dieta Nacional', aliases: ['Dieta Nacional', 'La Dieta'], h: ['Su nombre también se traduce como Dieta.', 'Está formado por dos cámaras.', 'Empieza por D.'] },
  { c: 'Política', q: '¿Cómo se llama la cámara baja del Parlamento de India?', a: 'Lok Sabha', aliases: ['La Lok Sabha'], h: ['Su nombre procede del hindi.', 'Sus integrantes son elegidos por votación.', 'La respuesta tiene dos palabras.'] },
  { c: 'Política', q: '¿En qué ciudad se encuentra la sede de la Unión Africana?', a: 'Adís Abeba', aliases: ['Addis Ababa', 'Addis Abeba', 'Adis Abeba'], h: ['Es la capital de Etiopía.', 'Está en África oriental.', 'Su nombre empieza por Adís.'] },
  { c: 'Política', q: '¿Cómo se llama el sistema político en el que la ciudadanía elige representantes mediante elecciones?', a: 'Democracia representativa', aliases: ['Una democracia representativa'], h: ['La ciudadanía participa eligiendo representantes.', 'Incluye elecciones.', 'La respuesta termina en representativa.'] },

  { c: 'Religión', q: '¿Cuál es el libro sagrado principal del islam?', a: 'El Corán', aliases: ['Corán', 'Koran', 'Quran'], h: ['Está dividido en capítulos llamados suras.', 'Su nombre empieza por C.', 'Es el texto sagrado de los musulmanes.'] },
  { c: 'Religión', q: '¿Qué texto sagrado es central en el judaísmo?', a: 'La Torá', aliases: ['Torá', 'Tora'], h: ['Es parte del Tanaj.', 'Su nombre tiene cuatro letras.', 'Empieza por T.'] },
  { c: 'Religión', q: '¿Cómo se llama la colección de textos sagrados del cristianismo?', a: 'La Biblia', aliases: ['Biblia'], h: ['Incluye el Antiguo y el Nuevo Testamento.', 'Su nombre empieza por B.', 'Es un libro que reúne varios libros.'] },
  { c: 'Religión', q: '¿Cómo se llaman algunos de los textos sagrados más antiguos del hinduismo?', a: 'Los Vedas', aliases: ['Vedas'], h: ['Son una colección de textos de la India antigua.', 'Su nombre empieza por V.', 'La respuesta tiene cinco letras.'] },
  { c: 'Religión', q: '¿Quién es considerado tradicionalmente el fundador del budismo?', a: 'Siddhartha Gautama', aliases: ['Buda', 'Gautama Buda'], h: ['También se le conoce como Buda.', 'Vivió en el sur de Asia.', 'Su apellido empieza por G.'] },
  { c: 'Religión', q: '¿En qué ciudad se encuentra la Kaaba, lugar central de peregrinación para los musulmanes?', a: 'La Meca', aliases: ['Meca'], h: ['Está en Arabia Saudita.', 'Allí se realiza la peregrinación del hach.', 'Su nombre tiene dos palabras.'] },
  { c: 'Religión', q: '¿Cómo se llama el mes de ayuno observado por los musulmanes?', a: 'Ramadán', aliases: ['Ramadan'], h: ['Forma parte del calendario islámico.', 'Durante este mes muchas personas ayunan desde el alba hasta el ocaso.', 'Empieza por R.'] },
  { c: 'Religión', q: '¿Qué festividad conocida como la fiesta de las luces celebran especialmente comunidades hindúes, jainistas y sijes?', a: 'Diwali', aliases: ['Deepavali'], h: ['Se celebra en distintas fechas según el calendario.', 'Es conocida por las lámparas y luces.', 'Empieza por D.'] },
  { c: 'Religión', q: '¿Cómo se llama el texto sagrado central del sijismo?', a: 'Guru Granth Sahib', aliases: ['El Guru Granth Sahib', 'Granth Sahib'], h: ['Es reverenciado como guía espiritual.', 'Su nombre tiene tres palabras.', 'Empieza por Guru.'] },
  { c: 'Religión', q: '¿Qué religión se asocia históricamente con los santuarios llamados jinja en Japón?', a: 'Sintoísmo', aliases: ['Shinto', 'Shintoísmo', 'Sintoismo'], h: ['Es una tradición religiosa originaria de Japón.', 'Sus santuarios suelen estar dedicados a los kami.', 'Empieza por S.'] },

  { c: 'Matemáticas', q: '¿Cuál es la raíz cuadrada de 144?', a: '12', aliases: ['Doce'], h: ['Es un número par.', '12 multiplicado por sí mismo da 144.', 'La respuesta es doce.'] },
  { c: 'Matemáticas', q: '¿Cuál es el valor aproximado de pi con dos decimales?', a: '3,14', aliases: ['3.14'], h: ['Es la constante que relaciona la circunferencia con el diámetro.', 'Empieza por 3,1.', 'La respuesta tiene dos decimales.'] },
  { c: 'Matemáticas', q: '¿Cuánto suman los ángulos interiores de un triángulo plano?', a: '180 grados', aliases: ['180°', '180'], h: ['Es menos que 200 grados.', 'Un ángulo llano mide esa cantidad.', 'La respuesta empieza por 180.'] },
  { c: 'Matemáticas', q: '¿Cuál es el área de un cuadrado cuyos lados miden 5 unidades?', a: '25 unidades cuadradas', aliases: ['25', '25 unidades'], h: ['Se multiplica el lado por sí mismo.', '5 por 5 es igual a…', 'La respuesta es veinticinco.'] },
  { c: 'Matemáticas', q: '¿A qué número decimal equivale la fracción tres cuartos?', a: '0,75', aliases: ['0.75', '75/100'], h: ['Es mayor que 0,5 y menor que 1.', 'En porcentaje equivale al 75%.', 'Empieza por cero coma siete.'] },
  { c: 'Matemáticas', q: '¿Cuál es el número primo más pequeño?', a: '2', aliases: ['Dos'], h: ['Es el único número primo par.', 'Solo tiene dos divisores positivos.', 'La respuesta es dos.'] },
  { c: 'Matemáticas', q: '¿Cuánto es 12 multiplicado por 8?', a: '96', aliases: ['Noventa y seis'], h: ['Es un número par.', '12 por 4 es 48; duplica esa cantidad.', 'Empieza por 9.'] },
  { c: 'Matemáticas', q: '¿Cuánto es 2 elevado a la quinta potencia?', a: '32', aliases: ['Treinta y dos'], h: ['Es 2 multiplicado por sí mismo cinco veces.', 'Es el doble de 16.', 'La respuesta es treinta y dos.'] },
  { c: 'Matemáticas', q: '¿Cuál es la mediana del conjunto 1, 3 y 5?', a: '3', aliases: ['Tres'], h: ['Los números ya están ordenados.', 'Es el valor que queda en el centro.', 'La respuesta es tres.'] },
  { c: 'Matemáticas', q: '¿Qué fórmula calcula la circunferencia de un círculo a partir de su radio?', a: '2πr', aliases: ['2 pi r', 'Dos pi por r'], h: ['Incluye la constante pi.', 'El radio aparece multiplicado por dos.', 'Empieza por 2π.'] },
  { c: 'Matemáticas', q: '¿Cómo se llama un ángulo que mide exactamente 90 grados?', a: 'Ángulo recto', aliases: ['Recto'], h: ['Aparece en las esquinas de un cuadrado.', 'Es la mitad de un ángulo llano.', 'Empieza por R.'] },
  { c: 'Matemáticas', q: '¿Cuánto es el 25% de 80?', a: '20', aliases: ['Veinte'], h: ['Es la cuarta parte de 80.', '25% equivale a un cuarto.', 'La respuesta es veinte.'] },

  { c: 'Geografía', q: '¿Cuál es la capital de China?', a: 'Pekín', aliases: ['Beijing'], h: ['Es una gran ciudad del norte del país.', 'Allí se encuentra la Ciudad Prohibida.', 'También se conoce como Beijing.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de India?', a: 'Nueva Delhi', aliases: ['New Delhi'], h: ['Es una ciudad del norte del país.', 'No es Bombay ni Calcuta.', 'Su nombre tiene dos palabras.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Pakistán?', a: 'Islamabad', h: ['Está al norte del país.', 'Su nombre comienza por I.', 'Es una ciudad planificada.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Vietnam?', a: 'Hanói', aliases: ['Hanoi'], h: ['Está en el norte del país.', 'Es una de las ciudades más antiguas de la región.', 'Empieza por H.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Tailandia?', a: 'Bangkok', h: ['Es una gran ciudad del sudeste asiático.', 'Su nombre oficial ceremonial es mucho más largo.', 'Empieza por B.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Nepal?', a: 'Katmandú', aliases: ['Kathmandu'], h: ['Está cerca de la cordillera del Himalaya.', 'Es la ciudad más grande del país.', 'Empieza por K.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Mongolia?', a: 'Ulán Bator', aliases: ['Ulaanbaatar', 'Ulan Bator'], h: ['Es la ciudad más grande del país.', 'Su nombre suele escribirse Ulaanbaatar en inglés.', 'Empieza por U.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Alemania?', a: 'Berlín', aliases: ['Berlin'], h: ['Fue dividida por un muro durante la Guerra Fría.', 'Es la ciudad más poblada del país.', 'Empieza por B.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Polonia?', a: 'Varsovia', aliases: ['Warsaw'], h: ['Está a orillas del río Vístula.', 'Es la ciudad más grande del país.', 'Empieza por V.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Noruega?', a: 'Oslo', h: ['Está en el sur del país, junto a un fiordo.', 'Su nombre tiene cuatro letras.', 'Empieza por O.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Irlanda?', a: 'Dublín', aliases: ['Dublin'], h: ['Está en la costa este de la isla.', 'Allí fluye el río Liffey.', 'Empieza por D.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Turquía?', a: 'Ankara', h: ['No es Estambul.', 'Está en la región de Anatolia.', 'Empieza por A.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Nigeria?', a: 'Abuya', aliases: ['Abuja'], h: ['Reemplazó a Lagos como capital en 1991.', 'Está en el centro del país.', 'Empieza por A.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Ghana?', a: 'Acra', aliases: ['Accra'], h: ['Es una ciudad costera de África occidental.', 'Está junto al golfo de Guinea.', 'Empieza por A.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Marruecos?', a: 'Rabat', h: ['Está en la costa atlántica.', 'No es Casablanca ni Marrakech.', 'Empieza por R.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Etiopía?', a: 'Adís Abeba', aliases: ['Addis Ababa', 'Addis Abeba', 'Adis Abeba'], h: ['Su nombre significa flor nueva en amárico.', 'También es sede de la Unión Africana.', 'Empieza por Adís.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Senegal?', a: 'Dakar', h: ['Está en el extremo occidental de África continental.', 'Es una ciudad portuaria.', 'Empieza por D.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de México?', a: 'Ciudad de México', aliases: ['CDMX', 'Mexico City'], h: ['Es una de las ciudades más grandes de América.', 'Se encuentra en el centro del país.', 'Su nombre incluye México.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Chile?', a: 'Santiago', aliases: ['Santiago de Chile'], h: ['Está en un valle junto a los Andes.', 'Es la ciudad más poblada del país.', 'Empieza por S.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Colombia?', a: 'Bogotá', aliases: ['Bogota'], h: ['Está en una meseta de los Andes.', 'Es una de las capitales más elevadas del mundo.', 'Empieza por B.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Ecuador?', a: 'Quito', h: ['Está cerca de la línea ecuatorial y de los Andes.', 'Su centro histórico es Patrimonio de la Humanidad.', 'Empieza por Q.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Cuba?', a: 'La Habana', aliases: ['Habana', 'Havana'], h: ['Es una ciudad portuaria del Caribe.', 'Su casco antiguo es Patrimonio de la Humanidad.', 'Empieza por H.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Jamaica?', a: 'Kingston', h: ['Está en la costa sureste de la isla.', 'Es la ciudad más grande del país.', 'Empieza por K.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Uruguay?', a: 'Montevideo', h: ['Está junto al Río de la Plata.', 'Es la ciudad más poblada del país.', 'Empieza por M.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Paraguay?', a: 'Asunción', aliases: ['Asuncion'], h: ['Está junto al río Paraguay.', 'Es una de las ciudades más antiguas de Sudamérica.', 'Empieza por A.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Nueva Zelanda?', a: 'Wellington', h: ['Está en el extremo sur de la Isla Norte.', 'No es Auckland.', 'Empieza por W.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Fiyi?', a: 'Suva', aliases: ['Suva'], h: ['Está en la isla de Viti Levu.', 'Es una ciudad portuaria del Pacífico.', 'Empieza por S.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Papúa Nueva Guinea?', a: 'Port Moresby', aliases: ['Puerto Moresby'], h: ['Está en la costa sur del país.', 'Su nombre tiene dos palabras.', 'Empieza por Port.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Camboya?', a: 'Nom Pen', aliases: ['Phnom Penh', 'Phnom-Penh'], h: ['Es la ciudad más grande del país.', 'Se encuentra en la confluencia de varios ríos.', 'Su nombre suele escribirse Phnom Penh.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Laos?', a: 'Vientián', aliases: ['Vientiane', 'Vientian'], h: ['Está junto al río Mekong.', 'Es la ciudad más grande del país.', 'Empieza por V.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Uzbekistán?', a: 'Taskent', aliases: ['Tashkent'], h: ['Es una de las ciudades más grandes de Asia Central.', 'Su nombre suele escribirse Tashkent.', 'Empieza por T.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Catar?', a: 'Doha', aliases: ['Qatar'], h: ['Es una ciudad de la península arábiga.', 'Está junto al golfo Pérsico.', 'Empieza por D.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Irak?', a: 'Bagdad', aliases: ['Baghdad'], h: ['Está junto al río Tigris.', 'Fue un importante centro histórico de aprendizaje.', 'Empieza por B.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Líbano?', a: 'Beirut', h: ['Es una ciudad portuaria del Mediterráneo.', 'Es la ciudad más grande del país.', 'Empieza por B.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Hungría?', a: 'Budapest', h: ['El Danubio atraviesa esta ciudad.', 'Se formó históricamente a partir de dos zonas urbanas.', 'Empieza por B.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Suecia?', a: 'Estocolmo', aliases: ['Stockholm'], h: ['Se extiende sobre varias islas.', 'Está junto al mar Báltico.', 'Empieza por E.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Austria?', a: 'Viena', aliases: ['Vienna'], h: ['Está junto al río Danubio.', 'Fue un importante centro de la música clásica.', 'Empieza por V.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Chequia?', a: 'Praga', aliases: ['Prague'], h: ['Su centro histórico está junto al río Moldava.', 'Es conocida por su castillo y su puente medieval.', 'Empieza por P.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Rumania?', a: 'Bucarest', aliases: ['Bucharest'], h: ['Es la ciudad más grande del país.', 'Está en el sureste de Europa.', 'Empieza por B.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Mali?', a: 'Bamako', h: ['Está junto al río Níger.', 'Es la ciudad más grande del país.', 'Empieza por B.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Ruanda?', a: 'Kigali', h: ['Está en el centro del país.', 'Es la ciudad más grande de Ruanda.', 'Empieza por K.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Uganda?', a: 'Kampala', h: ['Está cerca del lago Victoria.', 'Es la ciudad más grande del país.', 'Empieza por K.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Angola?', a: 'Luanda', h: ['Es una ciudad portuaria del Atlántico.', 'Es la ciudad más grande del país.', 'Empieza por L.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Namibia?', a: 'Windhoek', h: ['Está en el interior del país.', 'Es la ciudad más grande de Namibia.', 'Empieza por W.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Botsuana?', a: 'Gaborone', aliases: ['Gaborone'], h: ['Está cerca de la frontera con Sudáfrica.', 'Es la ciudad más grande del país.', 'Empieza por G.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Madagascar?', a: 'Antananarivo', aliases: ['Tananarive'], h: ['Está en las tierras altas centrales de la isla.', 'Es la ciudad más grande del país.', 'Empieza por A.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Costa Rica?', a: 'San José', aliases: ['San Jose'], h: ['Está en el Valle Central.', 'Es la ciudad más poblada del país.', 'Su nombre tiene dos palabras.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Panamá?', a: 'Ciudad de Panamá', aliases: ['Panamá', 'Panama City', 'Panama'], h: ['Está junto al océano Pacífico.', 'El canal interoceánico está cerca de la ciudad.', 'Su nombre incluye el del país.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Venezuela?', a: 'Caracas', h: ['Está en el norte del país.', 'Se encuentra en un valle cerca del mar Caribe.', 'Empieza por C.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Honduras?', a: 'Tegucigalpa', aliases: ['Tegus'], h: ['Está en el interior montañoso del país.', 'Su nombre empieza por T.', 'Es la ciudad más grande de Honduras.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de República Dominicana?', a: 'Santo Domingo', h: ['Está en la costa sur de la isla La Española.', 'Fue fundada en el siglo XV.', 'Su nombre tiene dos palabras.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Bahamas?', a: 'Nasáu', aliases: ['Nassau', 'Nasau'], h: ['Está en la isla de Nueva Providencia.', 'Es una ciudad portuaria del Caribe.', 'Empieza por N.'] },
  { c: 'Geografía', q: '¿Cuál es la capital de Guyana?', a: 'Georgetown', h: ['Está en la costa atlántica de Sudamérica.', 'Su nombre recuerda a un rey británico.', 'Empieza por G.'] },
  { c: 'Geografía', q: '¿Cuál es la capital constitucional de Bolivia?', a: 'Sucre', aliases: ['La ciudad de Sucre'], h: ['La sede del gobierno está en La Paz.', 'Su nombre honra a un líder de la independencia.', 'Empieza por S.'] },
  { c: 'Geografía', q: '¿En qué continente se encuentra el desierto del Sahara?', a: 'África', aliases: ['Africa'], h: ['Es el desierto cálido más extenso del mundo.', 'Se extiende por el norte del continente.', 'Empieza por A.'] },
  { c: 'Geografía', q: '¿En qué cordillera se encuentra el monte Aconcagua?', a: 'Los Andes', aliases: ['Andes', 'La cordillera de los Andes'], h: ['Está en Sudamérica.', 'Es la montaña más alta fuera de Asia.', 'La respuesta contiene Andes.'] },
  { c: 'Geografía', q: '¿En qué país se encuentra el monte Kilimanjaro?', a: 'Tanzania', h: ['Está en África oriental.', 'Es la montaña más alta de África.', 'Empieza por T.'] },
  { c: 'Geografía', q: '¿Cuál es el lago más profundo del mundo?', a: 'El lago Baikal', aliases: ['Baikal'], h: ['Está en Siberia, Rusia.', 'Contiene una gran parte del agua dulce superficial del planeta.', 'Su nombre empieza por B.'] },
  { c: 'Geografía', q: '¿En qué océano se encuentran las islas Maldivas?', a: 'Océano Índico', aliases: ['El Índico', 'Indico'], h: ['Está al sur de Asia.', 'Baña las costas de India y África oriental.', 'Empieza por Índico.'] },

  // Preguntas temáticas nuevas, añadidas al final para conservar los IDs históricos.
  { c: 'Cine y música', q: '¿Qué actriz interpreta a Hermione Granger en las películas de Harry Potter?', a: 'Emma Watson', aliases: ['Watson'], h: ['Es una actriz británica.', 'La saga adapta los libros de J. K. Rowling.', 'Su nombre empieza por Emma.'] },
  { c: 'Cine y música', q: '¿Qué actor interpreta a Jack Dawson en la película Titanic de 1997?', a: 'Leonardo DiCaprio', aliases: ['Leonardo Dicaprio', 'DiCaprio'], h: ['También protagonizó El renacido.', 'Su apellido empieza por D.', 'Su nombre tiene dos partes.'] },
  { c: 'Cine y música', q: '¿Quién dirigió la película Pulp Fiction?', a: 'Quentin Tarantino', aliases: ['Tarantino'], h: ['Es un director y guionista estadounidense.', 'También dirigió Kill Bill.', 'Su apellido empieza por T.'] },
  { c: 'Cine y música', q: '¿Qué actor protagoniza la película Forrest Gump?', a: 'Tom Hanks', aliases: ['Thomas Hanks'], h: ['También protagonizó Náufrago.', 'Su nombre tiene dos palabras.', 'Su apellido empieza por H.'] },
  { c: 'Cine y música', q: '¿Qué cantante británica publicó el álbum Back to Black?', a: 'Amy Winehouse', aliases: ['Winehouse'], h: ['Fue conocida por su voz de soul.', 'El álbum incluye la canción Rehab.', 'Su nombre empieza por Amy.'] },
  { c: 'Cine y música', q: '¿Qué cantante estadounidense publicó el álbum 1989?', a: 'Taylor Swift', aliases: ['Swift'], h: ['Es cantante y compositora.', 'El título coincide con su año de nacimiento.', 'Su apellido empieza por S.'] },
  { c: 'Gastronomía', q: '¿Cuál es el ingrediente principal del guacamole?', a: 'Aguacate', aliases: ['Palta'], h: ['Es una fruta verde y cremosa.', 'Se usa mucho en la cocina mexicana.', 'Empieza por A.'] },
  { c: 'Gastronomía', q: '¿Qué cereal se usa tradicionalmente como base del sushi?', a: 'Arroz', h: ['Se cocina y se sazona con vinagre.', 'Es un cereal de grano pequeño.', 'Empieza por A.'] },
  { c: 'Gastronomía', q: '¿Qué legumbre es la base tradicional del hummus?', a: 'Garbanzo', aliases: ['Garbanzos'], h: ['Es una legumbre redonda.', 'También se usa en guisos y ensaladas.', 'Empieza por G.'] },
  { c: 'Gastronomía', q: '¿Qué postre italiano se prepara tradicionalmente con café y mascarpone?', a: 'Tiramisú', aliases: ['Tiramisu'], h: ['Suele espolvorearse con cacao.', 'Su nombre tiene cuatro sílabas.', 'Empieza por T.'] },
  { c: 'Gastronomía', q: '¿Qué especia de color amarillo intenso se obtiene de una raíz y se usa en muchos curris?', a: 'Cúrcuma', aliases: ['Curcuma'], h: ['También se conoce como turmeric en inglés.', 'Se obtiene de una planta de la familia del jengibre.', 'Empieza por C.'] },
  { c: 'Gastronomía', q: '¿De qué país es originaria la paella?', a: 'España', aliases: ['España, especialmente Valencia'], h: ['Es un plato asociado especialmente con Valencia.', 'Se prepara con arroz.', 'Empieza por E.'] },
  { c: 'Gastronomía', q: '¿Qué ingrediente fermentado de soya se usa para preparar la sopa de miso?', a: 'Pasta de miso', aliases: ['Miso'], h: ['Es un condimento tradicional japonés.', 'Se elabora con soya fermentada.', 'Su nombre tiene dos sílabas.'] },
  { c: 'Ciencia', q: '¿Qué físico desarrolló la teoría de la relatividad?', a: 'Albert Einstein', aliases: ['Einstein'], h: ['Nació en Alemania y trabajó en varios países.', 'Recibió el Nobel de Física en 1921.', 'Su apellido empieza por E.'] },
  { c: 'Ciencia', q: '¿Qué matemática y escritora es considerada pionera de la programación por su trabajo sobre la máquina analítica?', a: 'Ada Lovelace', aliases: ['Lovelace'], h: ['Colaboró con Charles Babbage.', 'Vivió en el siglo XIX.', 'Su nombre empieza por Ada.'] },
  { c: 'Política', q: '¿Qué líder sudafricano fue elegido presidente en 1994 tras el fin del apartheid?', a: 'Nelson Mandela', aliases: ['Mandela'], h: ['Pasó muchos años en prisión.', 'Fue un referente de la lucha contra el apartheid.', 'Su apellido empieza por M.'] },
  { c: 'Historia', q: '¿Qué dos hermanos estadounidenses realizaron un vuelo controlado con motor en 1903?', a: 'Los hermanos Wright', aliases: ['Hermanos Wright', 'Orville y Wilbur Wright', 'Wright'], h: ['Eran pioneros de la aviación.', 'El vuelo ocurrió en Kitty Hawk.', 'Su apellido empieza por W.'] },
  { c: 'Religión', q: '¿En qué ciudad se encuentra la basílica de San Pedro, centro importante de la Iglesia católica?', a: 'Ciudad del Vaticano', aliases: ['Vaticano'], h: ['Es un estado independiente dentro de Roma.', 'Su nombre incluye la palabra Vaticano.', 'Empieza por C.'] },
  { c: 'Religión', q: '¿Cómo se llama el periodo de reflexión y ayuno que precede a la Pascua en muchas tradiciones cristianas?', a: 'Cuaresma', h: ['Tradicionalmente dura alrededor de cuarenta días.', 'Su nombre está relacionado con el número cuarenta.', 'Empieza por C.'] },
  { c: 'Anatomía', q: '¿Qué estructura ósea protege el cerebro?', a: 'El cráneo', aliases: ['Cráneo'], h: ['Forma parte de la cabeza.', 'Rodea y protege el encéfalo.', 'Empieza por C.'] },
  { c: 'Anatomía', q: '¿Qué músculo separa el tórax del abdomen y participa en la respiración?', a: 'El diafragma', aliases: ['Diafragma'], h: ['Se mueve al inhalar y exhalar.', 'Está debajo de los pulmones.', 'Empieza por D.'] },
  { c: 'Anatomía', q: '¿Cuántas cavidades tiene el corazón humano?', a: 'Cuatro', aliases: ['4'], h: ['Se dividen en aurículas y ventrículos.', 'Hay dos en la parte superior y dos en la inferior.', 'La respuesta es cuatro.'] },
  { c: 'Anatomía', q: '¿Qué parte coloreada del ojo regula el tamaño de la pupila?', a: 'El iris', aliases: ['Iris'], h: ['Puede ser azul, verde, marrón u otros tonos.', 'Rodea la pupila.', 'Empieza por I.'] },
];

const PREFIXES = [
  'Reto relámpago:',
  'Pregunta sorpresa:',
  'En esta ronda:',
  'Desafío de cultura:',
  'Pon a prueba tu memoria:',
  'Trivia exprés:',
  'Desafío para expertos:',
  'Pregunta al azar:',
  'Ronda de conocimiento:',
  '¡Atención, pregunta!',
];
const SUFFIXES = [
  '',
  'Responde antes de que se agote el tiempo.',
  'Escribe el dato exacto.',
  'Usa el nombre más conocido.',
  'Aceptamos la forma más habitual.',
  'Céntrate en el dato principal.',
  'No hace falta explicar el porqué.',
  '¿Cuál es tu respuesta?',
  'El tiempo ya está corriendo.',
  'Tu turno: responde ahora.',
];

const MULTIPLE_CHOICE_BASE = [
  { c: 'Geografía', q: '¿Qué río atraviesa Budapest?', a: 'El Danubio', d: ['El Rin', 'El Sena', 'El Tajo'] },
  { c: 'Geografía', q: '¿Qué estrecho separa España de Marruecos?', a: 'El estrecho de Gibraltar', d: ['El Bósforo', 'El canal de la Mancha', 'El estrecho de Dardanelos'] },
  { c: 'Geografía', q: '¿En qué país se encuentra la antigua ciudad de Petra?', a: 'Jordania', d: ['Egipto', 'Líbano', 'Siria'] },
  { c: 'Geografía', q: '¿Qué desierto se extiende por Mongolia y el norte de China?', a: 'El Gobi', d: ['El Sahara', 'El Kalahari', 'El Atacama'] },
  { c: 'Geografía', q: '¿En qué país está la ciudad costera de Dubrovnik?', a: 'Croacia', d: ['Montenegro', 'Grecia', 'Albania'] },
  { c: 'Geografía', q: '¿Cuál es el país más extenso de África?', a: 'Argelia', d: ['República Democrática del Congo', 'Sudán', 'Libia'] },
  { c: 'Geografía', q: '¿Cuál es la isla más grande del mundo, sin contar continentes?', a: 'Groenlandia', d: ['Madagascar', 'Borneo', 'Nueva Guinea'] },
  { c: 'Geografía', q: '¿Qué océano está entre África y Australia?', a: 'El océano Índico', d: ['El océano Atlántico', 'El océano Pacífico', 'El océano Ártico'] },
  { c: 'Geografía', q: '¿En qué país se encuentra la región histórica de Transilvania?', a: 'Rumania', d: ['Hungría', 'Bulgaria', 'Serbia'] },
  { c: 'Geografía', q: '¿Qué lago comparten Perú y Bolivia?', a: 'El lago Titicaca', d: ['El lago Victoria', 'El lago Baikal', 'El lago Chad'] },

  { c: 'Ciencia', q: '¿Qué valor indica un pH neutro?', a: '7', d: ['1', '5', '14'] },
  { c: 'Ciencia', q: '¿Qué carga eléctrica tiene un electrón?', a: 'Negativa', d: ['Positiva', 'Neutra', 'No tiene carga'] },
  { c: 'Ciencia', q: '¿Qué gas constituye la mayor parte de la atmósfera terrestre?', a: 'Nitrógeno', d: ['Oxígeno', 'Dióxido de carbono', 'Argón'] },
  { c: 'Ciencia', q: '¿Cómo se llama el paso directo de sólido a gas?', a: 'Sublimación', d: ['Condensación', 'Fusión', 'Solidificación'] },
  { c: 'Ciencia', q: '¿Qué instrumento mide la presión atmosférica?', a: 'Barómetro', d: ['Termómetro', 'Higrómetro', 'Anemómetro'] },
  { c: 'Ciencia', q: '¿Qué pigmento da a muchas plantas su color verde?', a: 'Clorofila', d: ['Melanina', 'Queratina', 'Hemoglobina'] },
  { c: 'Ciencia', q: '¿Qué proceso libera energía al unir núcleos atómicos ligeros?', a: 'Fusión nuclear', d: ['Fisión nuclear', 'Combustión', 'Evaporación'] },
  { c: 'Ciencia', q: '¿Qué movimiento de la Tierra produce el ciclo del día y la noche?', a: 'La rotación', d: ['La traslación', 'La precesión', 'La nutación'] },
  { c: 'Ciencia', q: '¿Cuál es la unidad más pequeña que conserva las propiedades de un elemento químico?', a: 'El átomo', d: ['La molécula', 'La célula', 'El protón'] },

  { c: 'Tecnología', q: '¿Qué dispositivo de almacenamiento usa memoria flash y no tiene partes móviles?', a: 'Una unidad SSD', d: ['Un disco Blu-ray', 'Un disco duro mecánico', 'Una cinta magnética'] },
  { c: 'Tecnología', q: '¿Qué dispositivo dirige el tráfico de datos entre redes?', a: 'Un router', d: ['Un teclado', 'Un monitor', 'Un escáner'] },
  { c: 'Tecnología', q: '¿Qué formato de archivo suele guardar datos en filas separados por comas?', a: 'CSV', d: ['PNG', 'MP3', 'HTML'] },
  { c: 'Tecnología', q: '¿Qué medio transmite datos mediante pulsos de luz por un cable?', a: 'La fibra óptica', d: ['El cable coaxial', 'El par trenzado', 'La cinta de cobre'] },
  { c: 'Tecnología', q: '¿Qué lenguaje de programación suele usar la extensión .py?', a: 'Python', d: ['Ruby', 'Java', 'C#'] },
  { c: 'Tecnología', q: '¿Qué componente procesa principalmente los gráficos en una computadora?', a: 'La GPU', d: ['La fuente de alimentación', 'La tarjeta de sonido', 'El ventilador'] },
  { c: 'Tecnología', q: '¿Cuántos bits forman normalmente un byte?', a: '8', d: ['4', '16', '32'] },
  { c: 'Tecnología', q: '¿Qué lenguaje se usa principalmente para definir estilos visuales en páginas web?', a: 'CSS', d: ['SQL', 'Bash', 'XML'] },
  { c: 'Tecnología', q: '¿Qué significan las siglas URL?', a: 'Localizador uniforme de recursos', d: ['Lenguaje universal de red', 'Registro unificado de enlaces', 'Ruta única de usuarios'] },

  { c: 'Historia', q: '¿Qué volcán sepultó la antigua ciudad romana de Pompeya?', a: 'El Vesubio', d: ['El Etna', 'El Stromboli', 'El Teide'] },
  { c: 'Historia', q: '¿Qué rey inglés selló la Carta Magna en 1215?', a: 'Juan sin Tierra', d: ['Ricardo Corazón de León', 'Enrique VIII', 'Eduardo I'] },
  { c: 'Historia', q: '¿En qué año entró en vigor el armisticio que puso fin a los combates de la Primera Guerra Mundial?', a: '1918', d: ['1914', '1916', '1921'] },
  { c: 'Historia', q: '¿En qué país comenzó el Renacimiento europeo?', a: 'Italia', d: ['Francia', 'Portugal', 'Países Bajos'] },
  { c: 'Historia', q: '¿Quién fue la primera mujer en recibir un Premio Nobel?', a: 'Marie Curie', d: ['Ada Lovelace', 'Florence Nightingale', 'Rosalind Franklin'] },
  { c: 'Historia', q: '¿En qué año tuvo lugar la batalla de Hastings?', a: '1066', d: ['955', '1215', '1492'] },
  { c: 'Historia', q: '¿En qué país se encuentra el monumento prehistórico de Stonehenge?', a: 'Inglaterra', d: ['Irlanda', 'Escocia', 'Gales'] },
  { c: 'Historia', q: '¿En qué ciudad se encuentra el Coliseo romano?', a: 'Roma', d: ['Atenas', 'Nápoles', 'Florencia'] },
  { c: 'Historia', q: '¿En qué año obtuvo India su independencia del Reino Unido?', a: '1947', d: ['1939', '1952', '1961'] },

  { c: 'Naturaleza', q: '¿Qué mamífero pone huevos?', a: 'El ornitorrinco', d: ['El koala', 'El delfín', 'El murciélago'] },
  { c: 'Naturaleza', q: '¿Cuántas patas tiene un insecto adulto?', a: 'Seis', d: ['Cuatro', 'Ocho', 'Diez'] },
  { c: 'Naturaleza', q: '¿Qué pigmentos de su alimento ayudan a que los flamencos tengan plumas rosadas?', a: 'Carotenoides', d: ['Clorofila', 'Melanina', 'Hemoglobina'] },
  { c: 'Naturaleza', q: '¿Cómo se llama un grupo de leones?', a: 'Manada', d: ['Bandada', 'Cardumen', 'Enjambre'] },
  { c: 'Naturaleza', q: '¿Qué sentido usan principalmente los murciélagos para orientarse en la oscuridad?', a: 'La ecolocalización', d: ['La magnetorrecepción', 'La visión infrarroja', 'La fotosíntesis'] },
  { c: 'Naturaleza', q: '¿Cuál es el reptil vivo más grande?', a: 'El cocodrilo de agua salada', d: ['El dragón de Komodo', 'La anaconda verde', 'La tortuga laúd'] },
  { c: 'Naturaleza', q: '¿Qué árbol produce bellotas?', a: 'El roble', d: ['El abedul', 'El arce', 'El abeto'] },
  { c: 'Naturaleza', q: '¿Qué ave no voladora es originaria de Nueva Zelanda?', a: 'El kiwi', d: ['El emú', 'El ñandú', 'El casuario'] },
  { c: 'Naturaleza', q: '¿De qué color es la sangre del cangrejo herradura?', a: 'Azul', d: ['Verde', 'Violeta', 'Amarilla'] },

  { c: 'Medicina', q: '¿Qué enfermedad puede causar una deficiencia grave de vitamina C?', a: 'Escorbuto', d: ['Raquitismo', 'Pelagra', 'Anemia falciforme'] },
  { c: 'Medicina', q: '¿Cuál es el órgano más grande del cuerpo humano?', a: 'La piel', d: ['El hígado', 'El pulmón', 'El intestino delgado'] },
  { c: 'Medicina', q: '¿Qué órganos filtran la sangre y producen orina?', a: 'Los riñones', d: ['Los pulmones', 'El páncreas', 'El bazo'] },
  { c: 'Medicina', q: '¿Qué hueso está en la parte delantera de la pierna, debajo de la rodilla?', a: 'La tibia', d: ['El fémur', 'El radio', 'La clavícula'] },
  { c: 'Medicina', q: '¿Qué parte del cerebro participa especialmente en el equilibrio y la coordinación?', a: 'El cerebelo', d: ['El hipotálamo', 'La amígdala', 'El bulbo olfatorio'] },
  { c: 'Medicina', q: '¿Qué grupo sanguíneo se considera donante universal de glóbulos rojos?', a: 'O negativo', d: ['AB positivo', 'A positivo', 'B negativo'] },
  { c: 'Medicina', q: '¿Cuál es la sustancia más dura del cuerpo humano?', a: 'El esmalte dental', d: ['El fémur', 'La queratina', 'El cartílago'] },
  { c: 'Medicina', q: '¿Cuántas vértebras cervicales suele tener una persona?', a: 'Siete', d: ['Cinco', 'Ocho', 'Doce'] },
  { c: 'Medicina', q: '¿Qué significan las siglas MRI en inglés para una técnica de diagnóstico por imágenes?', a: 'Imagen por resonancia magnética', d: ['Radiografía de movimiento interno', 'Inspección médica de reflejos', 'Registro metabólico integrado'] },

  { c: 'Entretenimiento', q: '¿Cómo se llama la ciudad ficticia donde vive Batman?', a: 'Gotham City', d: ['Metrópolis', 'Ciudad Central', 'Star City'] },
  { c: 'Entretenimiento', q: '¿Qué estudio produjo la película animada Shrek?', a: 'DreamWorks Animation', d: ['Pixar', 'Laika', 'Studio Ghibli'] },
  { c: 'Entretenimiento', q: '¿Cómo se llamó la consola de Nintendo lanzada en 2006, conocida por sus controles de movimiento?', a: 'Wii', d: ['GameCube', 'Switch', 'Nintendo 64'] },
  { c: 'Entretenimiento', q: '¿En qué saga aparece el Anillo Único?', a: 'El Señor de los Anillos', d: ['Las crónicas de Narnia', 'Dune', 'Harry Potter'] },
  { c: 'Entretenimiento', q: '¿Qué cantante suele ser llamada la Reina del Pop?', a: 'Madonna', d: ['Celine Dion', 'Cher', 'Tina Turner'] },
  { c: 'Entretenimiento', q: '¿Quién creó al detective Sherlock Holmes?', a: 'Arthur Conan Doyle', d: ['Agatha Christie', 'Edgar Allan Poe', 'Bram Stoker'] },
  { c: 'Entretenimiento', q: '¿Cómo se llama el héroe de la saga The Legend of Zelda?', a: 'Link', d: ['Cloud', 'Kirby', 'Samus'] },
  { c: 'Entretenimiento', q: '¿En qué juego de mesa se compran y alquilan propiedades?', a: 'Monopoly', d: ['Scrabble', 'Cluedo', 'Risk'] },
  { c: 'Entretenimiento', q: '¿Quién creó originalmente el videojuego The Sims?', a: 'Will Wright', d: ['Shigeru Miyamoto', 'Hideo Kojima', 'Sid Meier'] },

  { c: 'Arte y libros', q: '¿Quién pintó La persistencia de la memoria?', a: 'Salvador Dalí', d: ['Joan Miró', 'Diego Velázquez', 'Francisco de Goya'] },
  { c: 'Arte y libros', q: '¿Quién escribió Orgullo y prejuicio?', a: 'Jane Austen', d: ['Emily Brontë', 'Virginia Woolf', 'Mary Shelley'] },
  { c: 'Arte y libros', q: '¿Qué artista esculpió el David renacentista de mármol?', a: 'Miguel Ángel', d: ['Donatello', 'Bernini', 'Auguste Rodin'] },
  { c: 'Arte y libros', q: '¿Qué pintor está estrechamente asociado con el impresionismo y los nenúfares?', a: 'Claude Monet', d: ['Paul Cézanne', 'Edgar Degas', 'Henri Matisse'] },
  { c: 'Arte y libros', q: '¿Quién escribió la novela Frankenstein?', a: 'Mary Shelley', d: ['Jane Austen', 'Bram Stoker', 'Louisa May Alcott'] },
  { c: 'Arte y libros', q: '¿Qué forma poética japonesa suele organizarse en tres versos de 5, 7 y 5 sílabas?', a: 'Haiku', d: ['Soneto', 'Limerick', 'Oda'] },
  { c: 'Arte y libros', q: '¿Quién escribió La importancia de llamarse Ernesto?', a: 'Oscar Wilde', d: ['George Bernard Shaw', 'Charles Dickens', 'Samuel Beckett'] },
  { c: 'Arte y libros', q: '¿Qué compositor francés creó la ópera Carmen?', a: 'Georges Bizet', d: ['Claude Debussy', 'Maurice Ravel', 'Erik Satie'] },
  { c: 'Arte y libros', q: '¿Quién pintó La joven de la perla?', a: 'Johannes Vermeer', d: ['Rembrandt', 'Peter Paul Rubens', 'Frans Hals'] },

  { c: 'Política', q: '¿Cómo se llama la cámara baja del Congreso de Estados Unidos?', a: 'La Cámara de Representantes', d: ['El Senado', 'La Corte Suprema', 'El Gabinete'] },
  { c: 'Política', q: '¿Cuánto dura un mandato de senador en Estados Unidos?', a: 'Seis años', d: ['Dos años', 'Cuatro años', 'Ocho años'] },
  { c: 'Política', q: '¿En cuántos poderes se divide habitualmente el gobierno federal de Estados Unidos?', a: 'Tres', d: ['Dos', 'Cuatro', 'Cinco'] },
  { c: 'Política', q: '¿Qué significa que una autoridad ejerza un veto?', a: 'Que rechaza o bloquea una decisión', d: ['Que convoca una elección', 'Que aprueba un presupuesto', 'Que delega su cargo'] },
  { c: 'Política', q: '¿Qué característica tiene un parlamento bicameral?', a: 'Tiene dos cámaras', d: ['Tiene una sola cámara', 'Tiene tres cámaras', 'No tiene representantes'] },
  { c: 'Política', q: '¿Qué describe mejor el federalismo?', a: 'La distribución del poder entre un gobierno nacional y gobiernos regionales', d: ['La ausencia de gobiernos locales', 'El gobierno exclusivo de una monarquía', 'La elección directa de cada juez'] },
  { c: 'Política', q: '¿Qué es el quórum en una asamblea?', a: 'El mínimo de miembros necesario para sesionar', d: ['El resultado final de una votación', 'La duración de un mandato', 'La lista de candidatos'] },
  { c: 'Política', q: '¿Cómo se llama el parlamento de Israel?', a: 'La Knéset', d: ['La Dieta', 'El Bundestag', 'La Duma'] },
  { c: 'Política', q: '¿Qué protege principalmente el voto secreto?', a: 'La privacidad de la elección de cada votante', d: ['La identidad de los candidatos', 'El recuento de escaños', 'La fecha de las elecciones'] },

  { c: 'Religión', q: '¿Cómo se llama el lugar de culto de la tradición sij?', a: 'Gurdwara', d: ['Sinagoga', 'Pagoda', 'Basílica'] },
  { c: 'Religión', q: '¿Qué festividad judía es conocida como la fiesta de las luces?', a: 'Janucá', d: ['Pésaj', 'Purim', 'Sucot'] },
  { c: 'Religión', q: '¿Qué palabra sánscrita expresa el principio de no violencia en el jainismo?', a: 'Ahimsa', d: ['Karma', 'Dharma', 'Mantra'] },
  { c: 'Religión', q: '¿Cómo se llaman los espíritus o seres sagrados de la tradición sintoísta?', a: 'Kami', d: ['Devas', 'Serafines', 'Djinn'] },
  { c: 'Religión', q: '¿Cuál es el texto sagrado principal del zoroastrismo?', a: 'El Avesta', d: ['El Talmud', 'Los Vedas', 'El Tripitaka'] },
  { c: 'Religión', q: '¿Cómo se llama la torre que suele formar parte de una mezquita?', a: 'Minarete', d: ['Campanario', 'Estupa', 'Obelisco'] },
  { c: 'Religión', q: '¿Qué símbolo representa tradicionalmente la dualidad complementaria del taoísmo?', a: 'Yin y yang', d: ['La rueda del dharma', 'La estrella de David', 'La media luna'] },
  { c: 'Religión', q: '¿Cómo se llama el periodo cristiano de preparación y ayuno antes de Pascua?', a: 'Cuaresma', d: ['Adviento', 'Epifanía', 'Pentecostés'] },
  { c: 'Religión', q: '¿En qué lugar alcanzó Buda la iluminación según la tradición budista?', a: 'Bodh Gaya', d: ['Lhasa', 'Katmandú', 'Varanasi'] },

  { c: 'Matemáticas', q: '¿Cuántos lados tiene un hexágono?', a: 'Seis', d: ['Cinco', 'Siete', 'Ocho'] },
  { c: 'Matemáticas', q: '¿Cuántos grados tiene una vuelta completa?', a: '360', d: ['180', '270', '400'] },
  { c: 'Matemáticas', q: '¿Cuál es la raíz cuadrada de 81?', a: '9', d: ['8', '7', '10'] },
  { c: 'Matemáticas', q: '¿Qué número decimal representa el número binario 1101?', a: '13', d: ['11', '12', '14'] },
  { c: 'Matemáticas', q: '¿Cómo se calcula el área de un triángulo?', a: 'Base por altura dividido entre dos', d: ['Base por altura', 'La suma de sus lados', 'Lado por lado por lado'] },
  { c: 'Matemáticas', q: '¿Qué condición define a un número primo?', a: 'Tiene exactamente dos divisores positivos', d: ['Es divisible por todos los números pares', 'Siempre termina en 1', 'Es menor que diez'] },
  { c: 'Matemáticas', q: '¿Qué cantidad representa el número romano L?', a: '50', d: ['10', '100', '500'] },
  { c: 'Matemáticas', q: '¿Cuál es la probabilidad de obtener cara al lanzar una moneda equilibrada?', a: '1/2', d: ['1/4', '1/3', '3/4'] },
  { c: 'Matemáticas', q: '¿Cuántas caras tiene un cubo?', a: 'Seis', d: ['Cuatro', 'Ocho', 'Doce'] },

  // Preguntas temáticas nuevas, añadidas al final para conservar los IDs históricos.
  { c: 'Cine y música', q: '¿Qué actriz interpreta a Hermione Granger en las películas de Harry Potter?', a: 'Emma Watson', d: ['Keira Knightley', 'Natalie Portman', 'Daisy Ridley'] },
  { c: 'Cine y música', q: '¿Quién dirigió Pulp Fiction?', a: 'Quentin Tarantino', d: ['Martin Scorsese', 'Christopher Nolan', 'Ridley Scott'] },
  { c: 'Cine y música', q: '¿Qué actor protagonizó Forrest Gump?', a: 'Tom Hanks', d: ['Robin Williams', 'Morgan Freeman', 'Dustin Hoffman'] },
  { c: 'Cine y música', q: '¿Qué cantante británica publicó el álbum Back to Black?', a: 'Amy Winehouse', d: ['Adele', 'Dua Lipa', 'Lily Allen'] },
  { c: 'Cine y música', q: '¿Qué cantante lanzó el álbum 1989?', a: 'Taylor Swift', d: ['Beyoncé', 'Katy Perry', 'Lady Gaga'] },
  { c: 'Gastronomía', q: '¿Cuál es el ingrediente principal del guacamole?', a: 'Aguacate', d: ['Pepino', 'Calabacín', 'Espinaca'] },
  { c: 'Gastronomía', q: '¿Qué cereal se usa tradicionalmente como base del sushi?', a: 'Arroz', d: ['Trigo', 'Maíz', 'Cebada'] },
  { c: 'Gastronomía', q: '¿Qué legumbre es la base tradicional del hummus?', a: 'Garbanzo', d: ['Lenteja', 'Frijol negro', 'Guisante'] },
  { c: 'Gastronomía', q: '¿Qué postre italiano lleva tradicionalmente café y mascarpone?', a: 'Tiramisú', d: ['Panna cotta', 'Cannoli', 'Gelato'] },
  { c: 'Gastronomía', q: '¿Qué especia amarilla se usa en muchos curris y procede de una raíz?', a: 'Cúrcuma', d: ['Canela', 'Vainilla', 'Anís'] },
  { c: 'Gastronomía', q: '¿En qué comunidad autónoma española se originó la paella?', a: 'Comunidad Valenciana', d: ['Andalucía', 'Galicia', 'Castilla y León'] },
  { c: 'Ciencia', q: '¿Qué físico desarrolló la teoría de la relatividad?', a: 'Albert Einstein', d: ['Isaac Newton', 'Niels Bohr', 'Galileo Galilei'] },
  { c: 'Ciencia', q: '¿Qué matemática es considerada pionera de la programación por sus notas sobre la máquina analítica?', a: 'Ada Lovelace', d: ['Marie Curie', 'Katherine Johnson', 'Rosalind Franklin'] },
  { c: 'Política', q: '¿Quién fue elegido presidente de Sudáfrica en 1994 tras el fin del apartheid?', a: 'Nelson Mandela', d: ['Desmond Tutu', 'Thabo Mbeki', 'F. W. de Klerk'] },
  { c: 'Historia', q: '¿Qué hermanos realizaron un vuelo controlado con motor en 1903?', a: 'Los hermanos Wright', d: ['Los hermanos Lumière', 'Los hermanos Montgolfier', 'Los hermanos Marx'] },
  { c: 'Religión', q: '¿En qué ciudad-estado se encuentra la basílica de San Pedro?', a: 'Ciudad del Vaticano', d: ['Atenas', 'Jerusalén', 'Estambul'] },
  { c: 'Anatomía', q: '¿Qué estructura ósea protege el cerebro?', a: 'El cráneo', d: ['La clavícula', 'La pelvis', 'La rótula'] },
  { c: 'Anatomía', q: '¿Qué músculo separa el tórax del abdomen y ayuda a respirar?', a: 'El diafragma', d: ['El bíceps', 'El trapecio', 'El glúteo mayor'] },
  { c: 'Anatomía', q: '¿Cuántas cavidades tiene el corazón humano?', a: 'Cuatro', d: ['Dos', 'Tres', 'Cinco'] },
  { c: 'Anatomía', q: '¿Qué parte del ojo regula el tamaño de la pupila?', a: 'El iris', d: ['La retina', 'La córnea', 'El cristalino'] },
];

// Banco visual independiente de las trivias escrita y de selección múltiple.
// Cada concepto usa tres ilustraciones locales (SVG con símbolos), sin recursos externos.
const WORD_BASE = [
  ['Geografía', 'eclipse', ['☀️', '🌑', '🌘']],
  ['Geografía', 'brújula', ['🧭', '🗺️', '🧲']],
  ['Geografía', 'pirámide', ['🏜️', '🔺', '🐪']],
  ['Geografía', 'marea', ['🌊', '🌕', '🏖️']],
  ['Geografía', 'tornado', ['🌪️', '🏠', '🌫️']],
  ['Geografía', 'desierto', ['🐪', '🏜️', '🌵']],
  ['Geografía', 'aurora boreal', ['🌌', '❄️', '🧭']],
  ['Geografía', 'glaciar', ['🧊', '⛰️', '💧']],
  ['Geografía', 'archipiélago', ['🏝️', '🗺️', '⛵']],
  ['Geografía', 'volcán', ['🌋', '🪨', '🌫️']],
  ['Ciencia', 'gravedad', ['🍎', '🌍', '🛰️']],
  ['Ciencia', 'electricidad', ['⚡', '🔌', '💡']],
  ['Ciencia', 'fotosíntesis', ['🌱', '☀️', '💧']],
  ['Ciencia', 'microscopio', ['🔬', '🦠', '🧫']],
  ['Ciencia', 'ADN', ['🧬', '👨‍👩‍👧‍👦', '🔬']],
  ['Ciencia', 'átomo', ['⚛️', '⚡', '🧪']],
  ['Ciencia', 'ecosistema', ['🌳', '🦊', '🐟']],
  ['Ciencia', 'magnetismo', ['🧲', '🔩', '🧭']],
  ['Ciencia', 'órbita', ['🪐', '🛰️', '🌙']],
  ['Ciencia', 'cristalización', ['🧪', '❄️', '💎']],
  ['Medicina', 'pulmón', ['🫁', '🌬️', '🚭']],
  ['Medicina', 'corazón', ['🫀', '🩺', '💓']],
  ['Medicina', 'vacuna', ['💉', '🦠', '🛡️']],
  ['Medicina', 'esqueleto', ['🦴', '🩻', '💀']],
  ['Medicina', 'glóbulos rojos', ['🩸', '🫁', '🔴']],
  ['Medicina', 'insulina', ['🩸', '🍬', '💉']],
  ['Medicina', 'antibiótico', ['💊', '🦠', '🧫']],
  ['Medicina', 'dentista', ['🦷', '🪥', '🩺']],
  ['Medicina', 'cerebro', ['🧠', '💭', '⚡']],
  ['Medicina', 'fiebre', ['🌡️', '🤒', '🛌']],
  ['Entretenimiento', 'telescopio', ['🔭', '🌌', '🪐']],
  ['Entretenimiento', 'detective', ['🕵️', '🔎', '🧩']],
  ['Entretenimiento', 'misterio', ['🗝️', '🕯️', '❓']],
  ['Entretenimiento', 'marioneta', ['🎭', '🧵', '🪆']],
  ['Entretenimiento', 'karaoke', ['🎤', '🎶', '📺']],
  ['Entretenimiento', 'circo', ['🎪', '🤹', '🎟️']],
  ['Entretenimiento', 'ajedrez', ['♟️', '🏰', '👑']],
  ['Entretenimiento', 'cámara', ['📷', '🎞️', '🖼️']],
  ['Entretenimiento', 'rompecabezas', ['🧩', '🧠', '🖼️']],
  ['Entretenimiento', 'podcast', ['🎙️', '🎧', '📻']],
  ['Política', 'democracia', ['🗳️', '🏛️', '👥']],
  ['Política', 'constitución', ['📜', '⚖️', '🏛️']],
  ['Política', 'parlamento', ['🏛️', '🎙️', '🗳️']],
  ['Política', 'diplomacia', ['🤝', '🌐', '✉️']],
  ['Política', 'referéndum', ['🗳️', '📄', '👥']],
  ['Política', 'frontera', ['🗺️', '🚧', '🛂']],
  ['Política', 'impuesto', ['🧾', '🏦', '🏛️']],
  ['Política', 'embajada', ['🏢', '🌐', '🛂']],
  ['Política', 'veto', ['✋', '📜', '🏛️']],
  ['Política', 'sufragio', ['🗳️', '🪪', '👥']],
  ['Religión', 'peregrinación', ['🥾', '🗺️', '🛕']],
  ['Religión', 'meditación', ['🧘', '🕯️', '🌿']],
  ['Religión', 'templo', ['🛕', '🔔', '🙏']],
  ['Religión', 'manuscrito', ['📜', '🖋️', '📚']],
  ['Religión', 'festividad', ['🕯️', '🎉', '🌙']],
  ['Religión', 'campana', ['🔔', '⛪', '🎶']],
  ['Religión', 'ofrenda', ['🕯️', '🌸', '🙏']],
  ['Religión', 'monasterio', ['🏔️', '🛕', '🔔']],
  ['Religión', 'símbolo', ['☯️', '✡️', '☪️']],
  ['Religión', 'procesión', ['🕯️', '🚶', '🎶']],
  ['Matemáticas', 'fracción', ['🍕', '➗', '½']],
  ['Matemáticas', 'simetría', ['🦋', '🪞', '🔷']],
  ['Matemáticas', 'espiral', ['🐚', '🌀', '🌻']],
  ['Matemáticas', 'probabilidad', ['🎲', '🪙', '📊']],
  ['Matemáticas', 'geometría', ['📐', '🔺', '⚪']],
  ['Matemáticas', 'coordenadas', ['📍', '📈', '🗺️']],
  ['Matemáticas', 'porcentaje', ['💯', '🛍️', '➗']],
  ['Matemáticas', 'infinito', ['♾️', '🌌', '🔁']],
  ['Matemáticas', 'ángulo', ['📐', '📏', '🔺']],
  ['Matemáticas', 'estadística', ['📊', '🔢', '📈']],
  ['Naturaleza', 'polinización', ['🐝', '🌼', '🍯']],
  ['Naturaleza', 'hibernación', ['🐻', '❄️', '🛌']],
  ['Naturaleza', 'camuflaje', ['🦎', '🌿', '👀']],
  ['Naturaleza', 'metamorfosis', ['🐛', '🦋', '🌱']],
  ['Naturaleza', 'migración', ['🦅', '🧭', '🌍']],
  ['Naturaleza', 'arrecife', ['🐠', '🪸', '🌊']],
  ['Naturaleza', 'cosecha', ['🌾', '🚜', '🧺']],
  ['Naturaleza', 'sequía', ['☀️', '🏜️', '🥀']],
  ['Naturaleza', 'depredador', ['🦁', '🦓', '🐾']],
  ['Naturaleza', 'polen', ['🌼', '🐝', '🤧']],
  ['Tecnología', 'satélite', ['🛰️', '📡', '🌍']],
  ['Tecnología', 'código', ['💻', '🔢', '🧑‍💻']],
  ['Tecnología', 'robot', ['🤖', '⚙️', '🔋']],
  ['Tecnología', 'impresora 3D', ['🖨️', '🧱', '📐']],
  ['Tecnología', 'realidad virtual', ['🥽', '🎮', '🌐']],
  ['Tecnología', 'ciberseguridad', ['🔒', '💻', '🛡️']],
  ['Tecnología', 'dron', ['🚁', '📷', '🎮']],
  ['Tecnología', 'panel solar', ['☀️', '🔋', '🏠']],
  ['Tecnología', 'fibra óptica', ['💡', '🧵', '🌐']],
  ['Tecnología', 'inteligencia artificial', ['🧠', '💻', '🤖']],
  ['Arte y libros', 'acuarela', ['🎨', '💧', '🖌️']],
  ['Arte y libros', 'novela', ['📖', '✍️', '☕']],
  ['Arte y libros', 'escultura', ['🗿', '🪨', '🪚']],
  ['Arte y libros', 'biblioteca', ['📚', '🤫', '🏛️']],
  ['Arte y libros', 'poesía', ['✍️', '🌹', '📜']],
  ['Arte y libros', 'mosaico', ['🧩', '🟦', '🏛️']],
  ['Arte y libros', 'teatro', ['🎭', '🎟️', '🎬']],
  ['Arte y libros', 'caligrafía', ['🖋️', '📜', '✒️']],
  ['Arte y libros', 'ilustración', ['🖍️', '📖', '🖼️']],
  ['Arte y libros', 'óleo', ['🎨', '🖼️', '🖌️']],
  ['Deportes', 'esgrima', ['🤺', '⚔️', '🛡️']],
  ['Deportes', 'escalada', ['🧗', '🪢', '⛰️']],
  ['Deportes', 'maratón', ['🏃', '👟', '🏅']],
  ['Deportes', 'remo', ['🚣', '🌊', '🚣‍♀️']],
  ['Deportes', 'tiro con arco', ['🏹', '🎯', '🛡️']],
  ['Deportes', 'patinaje', ['⛸️', '🧊', '🏅']],
  ['Deportes', 'surf', ['🏄', '🌊', '🏖️']],
  ['Deportes', 'ciclismo', ['🚴', '🚲', '🏁']],
  ['Deportes', 'gimnasia', ['🤸', '🤸‍♀️', '🏅']],
  ['Deportes', 'buceo', ['🤿', '🐠', '🌊']],
];

const WORD_CLUE_ORDERS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];

const OPTION_ORDERS = [
  [0, 1, 2, 3], [0, 1, 3, 2], [0, 2, 1, 3], [0, 2, 3, 1], [0, 3, 1, 2], [0, 3, 2, 1],
  [1, 0, 2, 3], [1, 0, 3, 2], [1, 2, 0, 3], [1, 2, 3, 0], [1, 3, 0, 2], [1, 3, 2, 0],
  [2, 0, 1, 3], [2, 0, 3, 1], [2, 1, 0, 3], [2, 1, 3, 0], [2, 3, 0, 1], [2, 3, 1, 0],
  [3, 0, 1, 2], [3, 0, 2, 1], [3, 1, 0, 2], [3, 1, 2, 0], [3, 2, 0, 1], [3, 2, 1, 0],
];

// Materialize questions only when an ID is accessed. The full banks contain
// many variants, so building every object synchronously delayed the first UI
// render and made registration appear frozen on slower devices.
function createLazyArray(length, createItem) {
  const cache = new Map();
  const target = new Array(length);
  return new Proxy(target, {
    get(array, property, receiver) {
      if (property === 'length') return length;
      if (property === Symbol.iterator) {
        return function* () {
          for (let index = 0; index < length; index++) yield receiver[index];
        };
      }
      if (typeof property === 'string' && /^(0|[1-9]\d*)$/.test(property)) {
        const index = Number(property);
        if (index >= 0 && index < length) {
          if (!cache.has(index)) cache.set(index, createItem(index));
          return cache.get(index);
        }
      }
      return Reflect.get(array, property, receiver);
    },
  });
}

const QUESTIONS_PER_BASE = PREFIXES.length * SUFFIXES.length;
const QUESTION_BANK = createLazyArray(MULTIPLE_CHOICE_BASE.length * QUESTIONS_PER_BASE, (id) => {
  const baseIndex = Math.floor(id / QUESTIONS_PER_BASE);
  const variant = id % QUESTIONS_PER_BASE;
  const item = MULTIPLE_CHOICE_BASE[baseIndex];
  const prefix = PREFIXES[Math.floor(variant / SUFFIXES.length)];
  const suffix = SUFFIXES[variant % SUFFIXES.length];
  const choices = [item.a, ...item.d];
  const options = OPTION_ORDERS[(baseIndex + variant) % OPTION_ORDERS.length].map((index) => choices[index]);
  return {
    id, category: item.c,
    prompt: `${prefix} ${item.q}${suffix ? ` ${suffix}` : ''}`,
    answer: item.a, options, correctIndex: options.indexOf(item.a),
  };
});

// 10.000 rondas con orden de pistas variable, distribuidas entre los conceptos visuales.
const WORD_QUESTION_BANK = createLazyArray(10_000, (id) => {
  const baseIndex = id % WORD_BASE.length;
  const variant = Math.floor(id / WORD_BASE.length);
  const item = WORD_BASE[baseIndex];
  return {
    id, category: item[0], answer: item[1],
    clues: WORD_CLUE_ORDERS[variant % WORD_CLUE_ORDERS.length].map((index) => item[2][index]),
  };
});

function scrambleWord(answer, seed) {
  const letters = Array.from(String(answer || '').toLocaleLowerCase('es-ES'));
  let state = (seed + 0x9e3779b9) >>> 0;
  for (let i = letters.length - 1; i > 0; i--) {
    state = (state * 1664525 + 1013904223) >>> 0;
    const j = state % (i + 1);
    [letters[i], letters[j]] = [letters[j], letters[i]];
  }
  if (letters.join('') === String(answer || '').toLocaleLowerCase('es-ES') && letters.length > 1) {
    letters.push(letters.shift());
  }
  return letters.join('');
}

const ORDER_BASE = WORD_BASE.filter((item) => (
  /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+$/.test(item[1]) && Array.from(item[1]).length >= 4
));
const ORDER_QUESTION_BANK = createLazyArray(10_000, (id) => {
  const baseIndex = id % ORDER_BASE.length;
  const variant = Math.floor(id / ORDER_BASE.length);
  const [category, answer] = ORDER_BASE[baseIndex];
  return { id, category, answer, scrambled: scrambleWord(answer, variant * 131 + baseIndex) };
});

// El modo escrito conserva su propio banco, separado de las preguntas de opción múltiple.
const WRITTEN_QUESTION_BANK = createLazyArray(BASE_QUESTIONS.length * QUESTIONS_PER_BASE, (id) => {
  const baseIndex = Math.floor(id / QUESTIONS_PER_BASE);
  const variant = id % QUESTIONS_PER_BASE;
  const item = BASE_QUESTIONS[baseIndex];
  const prefix = PREFIXES[Math.floor(variant / SUFFIXES.length)];
  const suffix = SUFFIXES[variant % SUFFIXES.length];
  return {
    id, category: item.c,
    prompt: `${prefix} ${item.q}${suffix ? ` ${suffix}` : ''}`,
    answer: item.a,
    acceptedAnswers: [item.a, ...(item.aliases || [])],
  };
});

function pickWrittenQuestionAvoidingRecent(recentConceptIds = [], previousId = null) {
  const recent = new Set((Array.isArray(recentConceptIds) ? recentConceptIds : []).slice(-5));
  const previousConcept = Number.isInteger(previousId) ? Math.floor(previousId / QUESTIONS_PER_BASE) : -1;
  let concepts = BASE_QUESTIONS.map((_, index) => index).filter((index) => !recent.has(index));
  if (!concepts.length) concepts = BASE_QUESTIONS.map((_, index) => index);
  if (concepts.length > 1 && concepts.includes(previousConcept)) concepts = concepts.filter((index) => index !== previousConcept);
  if (!concepts.length) concepts = BASE_QUESTIONS.map((_, index) => index);
  const conceptId = concepts[Math.floor(Math.random() * concepts.length)];
  let variant = Math.floor(Math.random() * QUESTIONS_PER_BASE);
  let questionId = conceptId * QUESTIONS_PER_BASE + variant;
  if (questionId === previousId) {
    variant = (variant + 1) % QUESTIONS_PER_BASE;
    questionId = conceptId * QUESTIONS_PER_BASE + variant;
  }
  return questionId;
}

const INITIAL_STATE = {
  triviaActiva: '',
  round: 0,
  phase: 'idle',
  questionId: null,
  startedAt: 0,
  startedBy: '',
  scores: {},
  scoreWeek: '',
  resetWeek: '',
  badges: {},
  badgeCounts: {},
  profileColors: {},
  profileAvatars: {},
  profileNames: {},
  profileNameChecks: {},
  profileLikes: {},
  profileLikedBy: {},
  winner: null,
  lastGuess: null,
  guesses: [],
};

function normalizeAnswer(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0301\u0308]/g, '')
    .normalize('NFC')
    // Repite espacios consecutivos como uno, pero conserva el espacio entre palabras.
    // Así, "Los" y "Lo  s" no se consideran la misma respuesta.
    .replace(/\s+/g, ' ');
}

// Diccionario local, agrupado por categoría para validar STOP sin red.
// Las respuestas se comparan normalizadas, por lo que no distinguen tildes ni mayúsculas.
const STOP_VALID_ENTRIES = Object.fromEntries([
  ['Nombre', 'Aarón|Abel|Abigail|Adriana|Agustín|Alba|Alejandro|Alejandra|Alfonso|Alma|Amalia|Amanda|Ana|Andrés|Ángel|Angélica|Antonio|Ariadna|Arturo|Aurora|Beatriz|Benjamín|Bruno|Camila|Carlos|Carmen|Carolina|Catalina|Cecilia|Clara|Claudia|Cristina|Daniel|Daniela|David|Diego|Dolores|Eduardo|Elena|Emilia|Emilio|Emma|Enrique|Esteban|Estefanía|Eva|Fabián|Felipe|Fernando|Francisco|Gabriel|Gabriela|Gerardo|Gonzalo|Guadalupe|Guillermo|Héctor|Hugo|Ignacio|Inés|Irene|Isabel|Iván|Javier|Joaquín|Jorge|José|Juan|Julia|Julieta|Laura|Leandro|Leonardo|Leticia|Lola|Lorenzo|Lucía|Luis|Manuel|Marcela|Marco|Marcos|Margarita|María|Mariana|Marina|Mario|Marta|Martín|Mateo|Matías|Mauricio|Mía|Miguel|Mónica|Natalia|Nicolás|Noelia|Olga|Óscar|Pablo|Patricia|Paula|Pedro|Rafael|Raúl|Renata|Ricardo|Roberto|Rocío|Rodrigo|Rosa|Samuel|Sandra|Santiago|Sara|Sergio|Silvia|Sofía|Sonia|Susana|Teresa|Tomás|Valentina|Valeria|Vanesa|Verónica|Vicente|Víctor|Victoria|Ximena|Ñusta|Yolanda|Zoe'],
  ['Apellido', 'Acosta|Aguilar|Aguirre|Alarcón|Alonso|Álvarez|Andrade|Arias|Arroyo|Ayala|Báez|Barrera|Barrios|Benítez|Blanco|Bravo|Cabrera|Calderón|Campos|Cano|Cárdenas|Carrasco|Castillo|Castro|Cervantes|Chávez|Cisneros|Cordero|Cortés|Cruz|Delgado|Domínguez|Durán|Escobar|Espinoza|Estrada|Figueroa|Flores|Franco|Fuentes|Gallardo|Galindo|Gallego|Galván|Gálvez|Garay|Garza|García|Gil|Gómez|González|Guerrero|Gutiérrez|Guzmán|Hernández|Herrera|Hidalgo|Ibarra|Iglesias|Jiménez|Juárez|Lara|León|López|Luna|Macías|Maldonado|Marín|Márquez|Medina|Méndez|Mendoza|Molina|Montero|Montes|Morales|Moreno|Moya|Muñoz|Navarro|Núñez|Ochoa|Ojeda|Olivares|Ortega|Ortiz|Pacheco|Padilla|Palacios|Paredes|Pascual|Peña|Pérez|Pineda|Quintana|Ramírez|Ramos|Reyes|Ríos|Rivera|Robles|Rodríguez|Rojas|Romero|Ruiz|Salazar|Sánchez|Santana|Santos|Serrano|Silva|Soto|Suárez|Tapia|Torres|Valdez|Valencia|Vargas|Vázquez|Vega|Velásquez|Vera|Vidal|Villa|Zamora'],
  ['País', 'Afganistán|Albania|Alemania|Andorra|Angola|Antigua y Barbuda|Arabia Saudita|Argelia|Argentina|Armenia|Australia|Austria|Azerbaiyán|Bahamas|Bangladés|Barbados|Baréin|Bélgica|Belice|Benín|Bielorrusia|Birmania|Bolivia|Bosnia y Herzegovina|Botsuana|Brasil|Brunéi|Bulgaria|Burkina Faso|Burundi|Bután|Cabo Verde|Camboya|Camerún|Canadá|Catar|Chad|Chile|China|Chipre|Colombia|Comoras|Corea del Norte|Corea del Sur|Costa de Marfil|Costa Rica|Croacia|Cuba|Dinamarca|Dominica|Ecuador|Egipto|El Salvador|Emiratos Árabes Unidos|Eritrea|Eslovaquia|Eslovenia|España|Estados Unidos|Estonia|Esuatini|Etiopía|Fiyi|Filipinas|Finlandia|Francia|Gabón|Gambia|Georgia|Ghana|Granada|Grecia|Guatemala|Guinea|Guinea-Bisáu|Guinea Ecuatorial|Guyana|Haití|Honduras|Hungría|India|Indonesia|Irak|Irán|Irlanda|Islandia|Islas Marshall|Islas Salomón|Israel|Italia|Jamaica|Japón|Jordania|Kazajistán|Kenia|Kirguistán|Kiribati|Kuwait|Laos|Lesoto|Letonia|Líbano|Liberia|Libia|Liechtenstein|Lituania|Luxemburgo|Madagascar|Malasia|Malaui|Maldivas|Malí|Malta|Marruecos|Mauricio|Mauritania|México|Micronesia|Moldavia|Mónaco|Mongolia|Montenegro|Mozambique|Namibia|Nauru|Nepal|Nicaragua|Níger|Nigeria|Noruega|Nueva Zelanda|Omán|Países Bajos|Pakistán|Palaos|Panamá|Papúa Nueva Guinea|Paraguay|Perú|Polonia|Portugal|Reino Unido|República Centroafricana|República Checa|República Democrática del Congo|República Dominicana|Ruanda|Rumania|Rusia|Samoa|San Marino|Santa Lucía|Senegal|Serbia|Seychelles|Sierra Leona|Singapur|Siria|Somalia|Sri Lanka|Sudáfrica|Sudán|Sudán del Sur|Suecia|Suiza|Surinam|Tailandia|Tanzania|Tayikistán|Timor Oriental|Togo|Tonga|Trinidad y Tobago|Túnez|Turkmenistán|Turquía|Tuvalu|Ucrania|Uganda|Uruguay|Uzbekistán|Vanuatu|Vaticano|Venezuela|Vietnam|Yemen|Yibuti|Zambia|Zimbabue'],
  ['Ciudad', 'Abu Dabi|Acapulco|Adís Abeba|Agra|Aguascalientes|Alejandría|Alicante|Ámsterdam|Ankara|Antofagasta|Atenas|Atlanta|Auckland|Bagdad|Bakú|Bangkok|Barcelona|Beirut|Belgrado|Berlín|Bogotá|Bombay|Boston|Brasilia|Bruselas|Budapest|Buenos Aires|Cairo|Calcuta|Canberra|Caracas|Cartagena|Chicago|Ciudad de México|Copenhague|Córdoba|Dakar|Damasco|Dublín|Dubái|Edimburgo|Estambul|Estocolmo|Florencia|Frankfurt|Ginebra|Giza|Guadalajara|Guatemala|Guayaquil|Hanoi|Helsinki|Hong Kong|Honolulu|Houston|Islamabad|Estocolmo|Jaipur|Jakarta|Jerusalén|Johannesburgo|Kabul|Kampala|Katmandú|Kiev|Kingston|Kuala Lumpur|La Habana|La Paz|Lima|Lisboa|Londres|Los Ángeles|Lyon|Madrid|Managua|Manila|Marrakech|Medellín|Melbourne|Miami|Milán|Montevideo|Montreal|Moscú|Nairobi|Nápoles|Nueva Delhi|Nueva York|Osaka|Oslo|Ottawa|París|Pekín|Perth|Praga|Quito|Rabat|Reikiavik|Río de Janeiro|Roma|Rosario|San José|San Juan|San Salvador|Santiago|Santo Domingo|São Paulo|Seúl|Shanghái|Singapur|Sídney|Sucre|Tegucigalpa|Teherán|Tokio|Toronto|Valencia|Varsovia|Venecia|Viena|Washington|Wellington|Xalapa|Xiamen|Xochimilco|Yakarta|Zaragoza'],
  ['Artista', 'Adele|Alejandro Sanz|Almodóvar|Amy Winehouse|Andy Warhol|Antonio Banderas|Bad Bunny|Banksy|Beyoncé|Bob Dylan|Botticelli|Bruno Mars|Celia Cruz|Cézanne|Chavela Vargas|Dali|David Bowie|Diego Rivera|Dua Lipa|Ed Sheeran|El Greco|Elton John|Enrique Iglesias|Frida Kahlo|Gabriel García Márquez|Goya|Gustav Klimt|Hokusai|Joaquín Sabina|Joan Miró|Jorge Luis Borges|José Carreras|Juan Gabriel|Kanye West|Karol G|Lady Gaga|Leonardo da Vinci|Lorca|Luis Miguel|Madonna|Marc Anthony|Mariah Carey|Matisse|Michael Jackson|Monet|Mozart|Pablo Neruda|Pablo Picasso|Picasso|Paul McCartney|Pedro Almodóvar|Prince|Rafael|Rembrandt|Rihanna|Rosalía|Salvador Dalí|Shakira|Shakira|Sia|Silvio Rodríguez|Soda Stereo|Taylor Swift|The Beatles|Tina Turner|Van Gogh|Velázquez|Violeta Parra|Whitney Houston|Yoko Ono'],
  ['Color', 'Aguamarina|Amarillo|Ámbar|Azul|Azul marino|Beige|Bermellón|Blanco|Burdeos|Caqui|Carmesí|Celeste|Cian|Cobre|Coral|Crema|Dorado|Escarlata|Fucsia|Granate|Gris|Índigo|Lavanda|Lila|Magenta|Marrón|Malva|Mostaza|Naranja|Negro|Ocre|Oliva|Oro|Púrpura|Rojo|Rosa|Salmón|Turquesa|Verde|Violeta'],
  ['Animal', 'Abeja|Águila|Alacrán|Alce|Alpaca|Anaconda|Anchoa|Anguila|Antílope|Araña|Ardilla|Armadillo|Atún|Avestruz|Avispa|Ballena|Bisonte|Búfalo|Búho|Burro|Caballo|Cabra|Caimán|Calamar|Camaleón|Camello|Canario|Cangrejo|Canguro|Caracol|Carpintero|Castor|Cebra|Cerdo|Chacal|Chimpancé|Ciervo|Cisne|Cocodrilo|Colibrí|Conejo|Cóndor|Cordero|Cuervo|Delfín|Dromedario|Elefante|Erizo|Escarabajo|Escorpión|Faisán|Flamenco|Foca|Gacela|Gallina|Gallo|Gato|Gaviota|Gepardo|Guepardo|Gorila|Grillo|Guacamayo|Guanaco|Hámster|Hiena|Hipopótamo|Hormiga|Iguana|Jabalí|Jaguar|Jirafa|Koala|Lagarto|Langosta|León|Leopardo|Llama|Lobo|Loro|Luciérnaga|Mariposa|Medusa|Morsa|Mosca|Mosquito|Murciélago|Nutria|Ñandú|Ocelote|Oso|Oveja|Panda|Pantera|Pato|Pavo|Pavo real|Pelícano|Perdiz|Perro|Pingüino|Polilla|Poni|Pulpo|Puma|Rana|Ratón|Reno|Rinoceronte|Salamandra|Salmón|Serpiente|Suricata|Tarántula|Tiburón|Tigre|Topo|Toro|Tortuga|Tucán|Vaca|Venado|Víbora|Zorro'],
  ['Cosa', 'Abanico|Abrelatas|Aguja|Alfombra|Anillo|Antena|Armario|Balde|Balón|Banco|Bandera|Bañera|Barco|Báscula|Batería|Bicicleta|Bolígrafo|Bolsa|Botella|Borrador|Brocha|Bufanda|Caja|Cajón|Calculadora|Cama|Cámara|Camisa|Candado|Candelabro|Cangilón|Cartera|Cartón|Casco|Cesta|Cinturón|Clavo|Coche|Cojín|Colchón|Cometa|Computadora|Copa|Cuchara|Cuchillo|Cuaderno|Cuadro|Cuerda|Destornillador|Disco|Escalera|Espejo|Estufa|Falda|Faro|Fregadero|Gafas|Guitarra|Hacha|Heladera|Hilo|Jabón|Jarra|Jarrón|Juguete|Lámpara|Lata|Lápiz|Llavero|Llave|Libro|Licuadora|Maceta|Madera|Maleta|Martillo|Mesa|Micrófono|Microondas|Mochila|Moneda|Motor|Muñeca|Navaja|Nevera|Olla|Ordenador|Pala|Papel|Paraguas|Pared|Pincel|Pizarra|Plato|Queso|Quena|Puerta|Radio|Regla|Reloj|Remo|Ropero|Sartén|Silla|Sofá|Sombrero|Taza|Teléfono|Televisor|Tenaza|Tenedor|Tijera|Tornillo|Tren|Trípode|Vaso|Ventana|Violín|Waflera|Xilófono|Yate|Yoyo|Yunque|Zapato']
].map(([category, entries]) => [category, new Set(entries.split('|').map(normalizeAnswer))]));

// Extensiones del vocabulario para cubrir más respuestas frecuentes y letras difíciles.
// Se agregan al diccionario normalizado; las palabras aún no incluidas siguen pudiendo votarse.
const STOP_EXTRA_VALID_ENTRIES = {
  'Nombre': 'Abril|Ainhoa|Aitana|Alan|Alicia|Amparo|Axel|Berenice|Bianca|Ciro|Cintia|Damián|Darío|Elías|Eloísa|Facundo|Fátima|Gina|Gregorio|Iker|Jimena|Karen|Kevin|Lara|Liam|Malena|Nadia|Nahuel|Nerea|Octavio|Paloma|Quirino|Rebeca|Salvador|Tadeo|Uma|Uriel|Valerio|Wendy|William|Yago|Zulema|Adán|Agustina|Alberto|Alejo|Alina|Amelia|Andrés|Aníbal|Anselmo|Armando|Bárbara|Belén|Berta|Braulio|Carla|César|Claudio|Dalia|Diana|Dora|Elisa|Ernesto|Estela|Félix|Flor|Francisca|Genaro|Gloria|Ingrid|Ismael|Jazmín|Jesús|Joel|Lautaro|Leonor|Lidia|Lina|Lorenza|Marisol|Néstor|Nora|Rita|Rubén|Samuel|Tamara|Tania|Thiago|Ulises|Violeta|Yamila|Zaira',
  'Apellido': 'Alvarado|Arce|Avendaño|Becerra|Beltrán|Bonilla|Bustamante|Castañeda|Contreras|Correa|De la Cruz|Escamilla|Esquivel|Ferrer|Frías|Gaitán|Galindo|Godoy|Granados|Huerta|Ledesma|Linares|Lozano|Maldonado|Mármol|Mena|Montoya|Murillo|Nájera|Orellana|Patiño|Quiñones|Rangel|Reynoso|Saldívar|Trejo|Ulloa|Urbina|Valdés|Villalobos|Wong|Ximénez|Yáñez|Zúñiga|Abarca|Agüero|Alonso|Aranda|Arellano|Arenas|Barajas|Barrientos|Batista|Bautista|Beltrane|Benavides|Bernal|Bolaños|Cabrera|Cáceres|Calvo|Camacho|Carvajal|Casas|Ceballos|Cervantes|Cifuentes|Collado|Coronado|Crespo|Dávila|De León|Del Río|Duarte|Enríquez|Escalante|Falcón|Fernández|Fonseca|Gálvez|Gamboa|García|Granados|Hidalgo|Lagos|Lara|Lemus|Mata|Mejía|Mora|Munguía|Paz|Ponce|Prieto|Rivas|Roldán|Rosales|Salinas|Solís|Toledo|Valle|Varela|Villarreal',
  'País': 'Congo|Estado de Palestina|Kosovo|Palestina|Qatar|República del Congo|Taiwán|Corea|Corea del Norte|Estados Unidos de América|Macedonia del Norte|Países Bajos|Reino de Marruecos|República de Corea|República de Irlanda|República de Panamá|República de Perú|República de Serbia|República de Singapur|República de Sudáfrica|República de Turquía|República de Uruguay|República de Venezuela|República Dominicana|El Vaticano|Timor-Leste|Congo-Kinshasa|Congo-Brazzaville',
  'Ciudad': 'A Coruña|Acapulco|Alicante|Arequipa|Asunción|Bamako|Cali|Córdoba|Cuenca|Durango|Encarnación|Fez|Guanajuato|Hermosillo|Iquitos|Jerez|Kigali|La Serena|León|Mérida|Nápoles|Oaxaca|Puebla|Quebec|Querétaro|Rancagua|Salamanca|Tijuana|Ushuaia|Valparaíso|Wuhan|Xalapa|Yakarta|Zacatecas|Abiyán|Aguascalientes|Almería|Antigua Guatemala|Arica|Arrecife|Bahía Blanca|Bangalore|Bari|Belo Horizonte|Bilbao|Bucaramanga|Cádiz|Cambridge|Cannes|Cartagena de Indias|Chihuahua|Ciudad Juárez|Colonia|Comodoro Rivadavia|Concepción|Culiacán|Curitiba|Denver|Detroit|Doha|El Alto|Esmeraldas|Floridablanca|Gijón|Granada|Guadalajara|Guantánamo|Guaranda|Ibiza|Ica|Jaén|La Plata|Las Vegas|Lima|Logroño|Manizales|Maracaibo|Mar del Plata|Mendoza|Málaga|Neuquén|Orlando|Palermo|Pasto|Pereira|Ponce|Porto|Puerto Plata|Punta Cana|Reims|Salta|San Antonio|San Cristóbal|San Francisco|San Miguel|Santa Cruz|Santa Marta|Santo Tomé|Sevilla|Tampico|Temuco|Toledo|Trujillo|Valencia|Valladolid|Veracruz|Viña del Mar|Zúrich',
  'Artista': 'Alicia Keys|Andrés Calamaro|Björk|Caetano Veloso|Charly García|Celia Cruz|Dua Lipa|Eros Ramazzotti|Fito Páez|Gloria Estefan|Harry Styles|Juanes|Katy Perry|Lila Downs|Maná|Nathy Peluso|Ozuna|Paco de Lucía|Quino|Residente|Shakira|Trueno|Vicente Fernández|Wisin|Xuxa|Yuri|Zoé|Aitana|Alejandro Fernández|Alfredo Zitarrosa|Ana Gabriel|Andrés Cepeda|Ángel Di María|Antonio Orozco|Aventura|Bacilos|Banda MS|Becky G|Belinda|Camilo|Carlos Vives|Chayanne|Christina Aguilera|C-Kan|Daddy Yankee|Danna Paola|David Bisbal|David Guetta|Demi Lovato|Don Omar|Eminem|Enanitos Verdes|Farruko|Gente de Zona|Gloria Trevi|Ha*Ash|J Balvin|Jesse & Joy|Joan Sebastian|José José|Julieta Venegas|Justin Bieber|K-Paz de la Sierra|La Oreja de Van Gogh|Los Ángeles Azules|Los Tigres del Norte|Luis Fonsi|Maluma|Marco Antonio Solís|Marc Anthony|Mon Laferte|Nach|Natalia Lafourcade|Nicky Jam|Pablo Alborán|Paquita la del Barrio|Pepe Aguilar|Romeo Santos|Ricky Martin|Rocío Dúrcal|Romeo|Rauw Alejandro|Soda Stereo|Tego Calderón|Thalía|Vicentico|Zion y Lennox',
  'Color': 'Amarillo canario|Amarillo limón|Azul petróleo|Azul rey|Bermellón|Borgoña|Carmesí|Damasco|Esmeralda|Frambuesa|Jade|Kiwi|Lila|Marfil|Obsidiana|Pizarra|Rojo cereza|Siena|Terracota|Ultramar|Vainilla|Wengué|Xanadú|Zafiro|Aguamarina|Añil|Azul acero|Azul eléctrico|Azul cielo|Azul oscuro|Azul claro|Bronce|Café|Canela|Castaño|Ceniza|Cereza|Chocolate|Cobre|Dorado|Fucsia|Gris claro|Gris oscuro|Hueso|Lavanda|Menta|Morado|Nácar|Ocre|Plateado|Rosa claro|Rosa pastel|Verde agua|Verde claro|Verde oscuro|Vino',
  'Animal': 'Albatros|Bacalao|Búfalo|Carpincho|Cernícalo|Chinchilla|Dingo|Equidna|Fletán|Gorrión|Guanaco|Impala|Jerbo|Kakapo|Lechuza|Mandril|Narval|Ñu|Okapi|Orca|Pangolín|Quebrantahuesos|Quetzal|Rémora|Sapo|Tarántula|Urraca|Vicuña|Wombat|Xoloitzcuintle|Yak|Yacaré|Zorzal|Abejorro|Acaro|Almeja|Anémona|Babuino|Besugo|Caballito de mar|Cacatúa|Cachorro|Calamar gigante|Carnero|Ciempiés|Cigüeña|Coyote|Dromedario|Escuerzo|Esturión|Gorila|Grulla|Jilguero|Langostino|Libélula|Lince|Lombriz|Manatí|Mejillón|Merluza|Mofeta|Morena|Ñacurutú|Ostra|Perca|Pez espada|Piraña|Pollo|Puercoespín|Quirquincho|Raya|Rana|Robalo|Ruiseñor|Tábano|Tejón|Tilapia|Tordo|Trucha|Tucura|Venado|Yegua|Zángano',
  'Cosa': 'Acuarela|Almohada|Arpa|Bumerán|Cencerro|Cilindro|Dado|Escoba|Flauta|Grapadora|Horno|Imán|Jabón|Kayak|Kétchup|Lupa|Molinillo|Ñandutí|Ocarina|Percha|Quinqué|Rallador|Soplete|Termo|Ukelele|Vitrina|Waflera|Walkie-talkie|Xilófono|Yunque|Zócalo|Aguacate|Alcancía|Alicate|Anzuelo|Arcilla|Azulejo|Bandeja|Balanza|Biberón|Bocina|Bombillo|Broche|Cacerola|Cafetera|Cajera|Cajita|Carretilla|Cascabel|Cazuela|Chaleco|Chapa|Chupete|Cilindro|Cojín|Colador|Cortina|Cubo|Cuchilla|Desarmador|Ducha|Enchufe|Escurridor|Escritorio|Espátula|Estuche|Fósforo|Gancho|Garaje|Gorra|Guante|Juguera|Ladrillo|Llavero|Manguera|Mantequilla|Mantel|Mecedora|Mermelada|Mortero|Orejera|Pañuelo|Papelera|Pasta|Pato|Peluche|Pesa|Pinza|Pistola|Portarretrato|Rasuradora|Rastrillo|Sábana|Sacapuntas|Sacacorchos|Serrucho|Timbre|Tiza|Toalla|Tornamesa|Trapeador|Vela|Ventilador|Yogur|Zanahoria',
};
Object.entries(STOP_EXTRA_VALID_ENTRIES).forEach(([category, entries]) => {
  const current = STOP_VALID_ENTRIES[category] || new Set();
  entries.split('|').map(normalizeAnswer).forEach((entry) => current.add(entry));
  STOP_VALID_ENTRIES[category] = current;
});

function stopAnswerStatus(category, value, letter) {
  const answer = String(value || '').trim();
  if (!answer) return 'empty';
  const normalized = normalizeAnswer(answer);
  if (!normalized.startsWith(normalizeAnswer(letter))) return 'wrong-letter';
  return STOP_VALID_ENTRIES[category]?.has(normalized) ? 'valid' : 'unknown';
}

function stopAnswerNeedsReview(state, targetAddr, category) {
  const answer = String(state?.answers?.[targetAddr]?.values?.[category] || '').trim().slice(0, 80);
  if (!answer || stopAnswerStatus(category, answer, state?.letter) !== 'unknown') return false;
  const eligible = (state.players || []).filter((player) => player.addr !== targetAddr);
  if (!eligible.length) return false;
  const record = state.answerVotes?.[targetAddr]?.[category];
  const matching = record?.answer === answer ? record : {};
  const eligibleAddrs = new Set(eligible.map((player) => player.addr));
  const votesNeeded = Math.floor(eligible.length / 2) + 1;
  const rejectVotes = [...new Set(matching.voters || [])].filter((addr) => eligibleAddrs.has(addr));
  const acceptVotes = [...new Set(matching.accepters || [])].filter((addr) => eligibleAddrs.has(addr));
  const voted = new Set([...rejectVotes, ...acceptVotes]);
  return !eligible.every((player) => voted.has(player.addr));
}

function stopPlayerReviewComplete(state, reviewerAddr) {
  if (!reviewerAddr || state?.phase !== 'review'
    || !(state.players || []).some((player) => player.addr === reviewerAddr)) return false;
  return (state.players || []).every((target) => {
    if (target.addr === reviewerAddr) return true;
    return (state.categories || []).every((category) => {
      const answer = String(state.answers?.[target.addr]?.values?.[category] || '').trim().slice(0, 80);
      if (!answer || stopAnswerStatus(category, answer, state.letter) !== 'unknown') return true;
      const record = state.answerVotes?.[target.addr]?.[category];
      if (record?.answer !== answer) return false;
      return [...new Set([...(record.voters || []), ...(record.accepters || [])])].includes(reviewerAddr);
    });
  });
}

function normalizeProfileName(value) {
  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function profilePinStorageKey(addr) {
  return `trivia-profile-pin:${encodeURIComponent(String(addr || ''))}`;
}

function profileReadMessagesStorageKey(addr) {
  return `trivia-profile-read-messages:${encodeURIComponent(String(addr || ''))}`;
}

function readProfileReadMessages(addr) {
  if (!addr) return [];
  try {
    const saved = JSON.parse(window.localStorage.getItem(profileReadMessagesStorageKey(addr)) || '[]');
    return Array.isArray(saved) ? saved.filter((id) => typeof id === 'string').slice(-500) : [];
  } catch { return []; }
}

function profileDeletedMessagesStorageKey(addr) {
  return `trivia-profile-deleted-messages:${encodeURIComponent(String(addr || ''))}`;
}

function readProfileDeletedMessages(addr) {
  if (!addr) return [];
  try {
    const saved = JSON.parse(window.localStorage.getItem(profileDeletedMessagesStorageKey(addr)) || '[]');
    return Array.isArray(saved) ? saved.filter((id) => typeof id === 'string').slice(-500) : [];
  } catch { return []; }
}

function profileColorStorageKey(addr) {
  return `trivia-profile-color:${encodeURIComponent(String(addr || ''))}`;
}

function readSavedProfileColor(addr) {
  if (!addr) return '';
  try {
    const color = String(window.localStorage.getItem(profileColorStorageKey(addr)) || '');
    return normalizeProfileColor(color);
  } catch { return ''; }
}

function appKeyStorageKey(addr) {
  return `trivia-app-key:${encodeURIComponent(String(addr || ''))}`;
}

function profileNameStorageKey(addr) {
  return `trivia-profile-name:${encodeURIComponent(String(addr || ''))}`;
}

function readSavedProfileName(addr) {
  if (!addr) return '';
  try { return String(window.localStorage.getItem(profileNameStorageKey(addr)) || '').trim().slice(0, 24); }
  catch { return ''; }
}

function readRememberedEntryName() {
  try {
    const saved = String(window.localStorage.getItem(REMEMBERED_ENTRY_NAME_KEY) || '').trim().slice(0, 24);
    if (saved) return saved;
  } catch { /* Try session storage when persistent storage is unavailable. */ }
  try { return String(window.sessionStorage.getItem(REMEMBERED_ENTRY_NAME_KEY) || '').trim().slice(0, 24); }
  catch { return ''; }
}

function rememberEntryName(value) {
  const name = String(value || '').trim().replace(/\s+/g, ' ').slice(0, 24);
  if (!name) return;
  try { window.localStorage.setItem(REMEMBERED_ENTRY_NAME_KEY, name); } catch { /* Use session storage as a fallback. */ }
  try { window.sessionStorage.setItem(REMEMBERED_ENTRY_NAME_KEY, name); } catch { /* Keep the current entry name in memory. */ }
}

function readRememberedEntryCredential() {
  for (const storage of [window.localStorage, window.sessionStorage]) {
    try {
      const saved = JSON.parse(storage.getItem(REMEMBERED_ENTRY_CREDENTIAL_KEY) || 'null');
      if (!saved || typeof saved !== 'object') continue;
      const name = String(saved.name || '').trim().slice(0, 24);
      const key = String(saved.key || '');
      if (name && claveValida(key)) return { name, key };
    } catch { /* Try the other storage area. */ }
  }
  return null;
}

function rememberEntryCredential(name, key) {
  const normalizedName = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 24);
  const credential = String(key || '');
  if (!normalizedName || !claveValida(credential)) return false;
  const value = JSON.stringify({ name: normalizedName, key: credential });
  let saved = false;
  for (const storage of [window.localStorage, window.sessionStorage]) {
    try {
      storage.setItem(REMEMBERED_ENTRY_CREDENTIAL_KEY, value);
      saved = true;
    } catch { /* Keep trying the other storage area. */ }
  }
  return saved;
}

function clearRememberedEntryCredential() {
  [window.localStorage, window.sessionStorage].forEach((storage) => {
    try { storage.removeItem(REMEMBERED_ENTRY_CREDENTIAL_KEY); } catch { /* The current login remains usable in memory. */ }
  });
}

function readSignedInSession(addr) {
  if (!addr) return null;
  try {
    const saved = JSON.parse(window.localStorage.getItem(SIGNED_IN_SESSION_KEY) || 'null');
    return saved && saved.addr === String(addr) && saved.profileId ? saved : null;
  } catch { return null; }
}

function rememberSignedInSession(addr, profileId, name) {
  if (!addr || !profileId) return;
  try {
    window.localStorage.setItem(SIGNED_IN_SESSION_KEY, JSON.stringify({
      addr: String(addr), profileId: String(profileId), name: String(name || '').trim().slice(0, 24),
    }));
  } catch { /* The authenticated session remains active until explicit logout in memory. */ }
}

function readEntryName(addr) {
  const profileName = readSavedProfileName(addr);
  if (profileName) return profileName;
  try {
    const saved = String(window.localStorage.getItem(PLAYER_NAME_STORAGE_KEY)
      || window.localStorage.getItem(LOCAL_ENTRY_NAME_KEY) || '').trim().slice(0, 24);
    if (saved) {
      window.localStorage.setItem(PLAYER_NAME_STORAGE_KEY, saved);
      window.localStorage.setItem(LOCAL_ENTRY_NAME_KEY, saved);
      return saved;
    }
    const legacy = String(window.localStorage.getItem(LEGACY_ENTRY_NAME_KEY)
      || window.localStorage.getItem(OLDER_ENTRY_NAME_KEY) || '').trim().slice(0, 24);
    if (legacy) {
      window.localStorage.setItem(LOCAL_ENTRY_NAME_KEY, legacy);
      return legacy;
    }
  } catch { /* Try session storage below if persistent storage is unavailable. */ }
  try {
    return String(window.sessionStorage.getItem(LOCAL_ENTRY_NAME_KEY)
      || window.sessionStorage.getItem(LEGACY_ENTRY_NAME_KEY)
      || window.sessionStorage.getItem(OLDER_ENTRY_NAME_KEY) || '').trim().slice(0, 24);
  } catch { return ''; }
}

function readSavedRoomAccentColors() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(ROOM_ACCENT_STORAGE_KEY) || '{}');
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {};
    const validColors = new Set(ROOM_ACCENT_OPTIONS.map((option) => option.value));
    return Object.fromEntries(Object.entries(saved).filter(([, color]) => validColors.has(color)));
  } catch { return {}; }
}

function readSavedAppView() {
  for (const storage of [window.sessionStorage, window.localStorage]) {
    try {
      const saved = JSON.parse(storage.getItem(APP_VIEW_STORAGE_KEY) || 'null');
      if (saved && typeof saved === 'object' && typeof saved.mode === 'string') return saved;
    } catch { /* Try the other storage area. */ }
  }
  return null;
}

function readSavedLocalTrivia() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(LOCAL_TRIVIA_STATE_KEY) || 'null');
    return saved && typeof saved === 'object' ? saved : {};
  } catch { return {}; }
}

const SAVED_APP_VIEW = readSavedAppView();
const SAVED_LOCAL_TRIVIA = readSavedLocalTrivia();

function readSavedSoloSimon() {
  const initialGame = { phase: 'chooseMode', mode: '', round: 0, sequence: [], previewEndsAt: 0, deadline: 0, hearts: 3, result: '', points: 0 };
  try {
    const saved = JSON.parse(window.localStorage.getItem(SOLO_SIMON_STORAGE_KEY) || 'null');
    if (!saved || typeof saved !== 'object') return { game: initialGame, input: [] };
    return {
      game: { ...initialGame, ...(saved.game || {}) },
      input: Array.isArray(saved.input) ? saved.input : [],
    };
  } catch { return { game: initialGame, input: [] }; }
}

const SAVED_SOLO_SIMON = readSavedSoloSimon();

let fallbackClientId = '';
function currentClientId() {
  if (session.selfAddr) return session.selfAddr;
  if (fallbackClientId) return fallbackClientId;
  try {
    let id = window.localStorage.getItem(LOCAL_CLIENT_ID_KEY);
    if (!id) {
      id = `temporal-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      window.localStorage.setItem(LOCAL_CLIENT_ID_KEY, id);
    }
    return id;
  } catch {
    fallbackClientId = `temporal-${Math.random().toString(36).slice(2, 12)}`;
    return fallbackClientId;
  }
}

function sha256HexFallback(text) {
  const bytes = new TextEncoder().encode(String(text));
  const paddedLength = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLength);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  const bitLength = bytes.length * 8;
  view.setUint32(paddedLength - 8, Math.floor(bitLength / 0x100000000), false);
  view.setUint32(paddedLength - 4, bitLength >>> 0, false);

  const constants = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  const hash = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const words = new Uint32Array(64);
  const rotateRight = (value, amount) => (value >>> amount) | (value << (32 - amount));

  for (let offset = 0; offset < paddedLength; offset += 64) {
    for (let index = 0; index < 16; index++) words[index] = view.getUint32(offset + index * 4, false);
    for (let index = 16; index < 64; index++) {
      const x = words[index - 15];
      const y = words[index - 2];
      const sigma0 = rotateRight(x, 7) ^ rotateRight(x, 18) ^ (x >>> 3);
      const sigma1 = rotateRight(y, 17) ^ rotateRight(y, 19) ^ (y >>> 10);
      words[index] = (words[index - 16] + sigma0 + words[index - 7] + sigma1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = hash;
    for (let index = 0; index < 64; index++) {
      const sum1 = rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25);
      const choice = (e & f) ^ (~e & g);
      const temp1 = (h + sum1 + choice + constants[index] + words[index]) >>> 0;
      const sum0 = rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22);
      const majority = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (sum0 + majority) >>> 0;
      h = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    hash[0] = (hash[0] + a) >>> 0; hash[1] = (hash[1] + b) >>> 0;
    hash[2] = (hash[2] + c) >>> 0; hash[3] = (hash[3] + d) >>> 0;
    hash[4] = (hash[4] + e) >>> 0; hash[5] = (hash[5] + f) >>> 0;
    hash[6] = (hash[6] + g) >>> 0; hash[7] = (hash[7] + h) >>> 0;
  }
  return hash.map((word) => word.toString(16).padStart(8, '0')).join('');
}

async function hashSha256(text) {
  const input = new TextEncoder().encode(String(text));
  if (window.crypto?.subtle) {
    try {
      const digest = await window.crypto.subtle.digest('SHA-256', input);
      return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
    } catch { /* Embedded WebViews may expose crypto.subtle but reject digest(). */ }
  }
  return sha256HexFallback(text);
}

async function hashProfilePin(pin, addr) {
  return hashSha256(`w2gbuilder-profile-pin-v1|${addr}|${pin}`);
}

async function hashPlayerPin(pin, profileName) {
  return hashSha256(`w2gbuilder-player-profile-v1|${normalizeProfileName(profileName)}|${pin}`);
}

async function hashPlayerPinV2(pin, profileName) {
  return hashSha256(`w2gbuilder-player-profile-v2|${normalizeProfileName(profileName)}|${pin}`);
}

async function hashPlayerCredential(clave, profileName) {
  return hashSha256(`w2gbuilder-player-profile-v3|${normalizeProfileName(profileName)}|${clave}`);
}

function bytesToBase64(bytes) {
  let binary = '';
  new Uint8Array(bytes).forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary);
}

function base64ToBytes(value) {
  const binary = atob(String(value || ''));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function randomBytes(length) {
  const bytes = new Uint8Array(length);
  window.crypto.getRandomValues(bytes);
  return bytes;
}

function validAdminSecret(value) {
  const secret = String(value || '');
  return secret.length >= ADMIN_SECRET_MIN_LENGTH && secret.length <= ADMIN_SECRET_MAX_LENGTH
    && secret.trim() === secret;
}

async function deriveAdminEncryptionKey(secret, salt) {
  if (!window.crypto?.subtle) throw new Error('El navegador no permite proteger la clave de admin.');
  const material = await window.crypto.subtle.importKey('raw', new TextEncoder().encode(secret), 'PBKDF2', false, ['deriveKey']);
  return window.crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: base64ToBytes(salt), iterations: 310000, hash: 'SHA-256' },
    material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  );
}

async function createAdminCredential(secret) {
  if (!window.crypto?.subtle) throw new Error('El navegador no permite crear la clave de admin.');
  const pair = await window.crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const salt = bytesToBase64(randomBytes(16));
  const iv = randomBytes(12);
  const privateBytes = await window.crypto.subtle.exportKey('pkcs8', pair.privateKey);
  const encryptionKey = await deriveAdminEncryptionKey(secret, salt);
  const encryptedPrivateKey = await window.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, encryptionKey, privateBytes);
  return {
    privateKey: pair.privateKey,
    credential: {
      publicKey: bytesToBase64(await window.crypto.subtle.exportKey('spki', pair.publicKey)),
      salt, iv: bytesToBase64(iv), encryptedPrivateKey: bytesToBase64(encryptedPrivateKey),
    },
  };
}

async function unlockAdminCredential(credential, secret) {
  if (!window.crypto?.subtle || !credential?.salt || !credential?.iv || !credential?.encryptedPrivateKey) {
    throw new Error('No hay una clave de admin protegida disponible.');
  }
  const encryptionKey = await deriveAdminEncryptionKey(secret, credential.salt);
  const privateBytes = await window.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: base64ToBytes(credential.iv) }, encryptionKey,
    base64ToBytes(credential.encryptedPrivateKey),
  );
  return window.crypto.subtle.importKey('pkcs8', privateBytes, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
}

function adminAuthMessage(type, addr, nonce) {
  return `w2gbuilder-admin-auth-v2|${String(type || '')}|${String(addr || '')}|${String(nonce || '')}`;
}

async function signAdminAuth(privateKey, type, addr, nonce) {
  const bytes = new TextEncoder().encode(adminAuthMessage(type, addr, nonce));
  return bytesToBase64(await window.crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, bytes));
}

async function verifyAdminAuthUpdate(payload, profileId) {
  if (!window.crypto?.subtle || profileId !== accountIdFromName(OFFICIAL_ADMIN_NICK)) return false;
  const addr = String(payload?._from || '');
  const nonce = String(payload?.nonce || '');
  if (!addr || !nonce || nonce.length > 120 || !payload?.signature) return false;
  if (['adminCredentialSet', 'adminBootstrap'].includes(payload.type) && ADMIN_PUBLIC_KEYS.has(profileId)) return false;
  const publicKeyEncoded = ['adminCredentialSet', 'adminBootstrap'].includes(payload.type)
    ? String(payload.publicKey || '') : ADMIN_PUBLIC_KEYS.get(profileId) || '';
  if (!publicKeyEncoded) return false;
  try {
    const publicKey = await window.crypto.subtle.importKey(
      'spki', base64ToBytes(publicKeyEncoded), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'],
    );
    const valid = await window.crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' }, publicKey, base64ToBytes(payload.signature),
      new TextEncoder().encode(adminAuthMessage(payload.type, addr, nonce)),
    );
    return valid;
  } catch { return false; }
}

function displayNameFor(addr, fallback, profileNames, players) {
  const saved = profileNames?.[addr]?.name;
  if (saved) return saved;
  const localSaved = readSavedProfileName(addr) || (addr === currentClientId() ? readEntryName() : '');
  if (localSaved) return localSaved;
  const supplied = String(fallback || '').trim();
  if (supplied && !/^jugador(?:\s+\d+)?$/i.test(supplied)) return supplied;
  const player = players.find((item) => item.addr === addr);
  if (player && Number.isInteger(player.slot)) return `Jugador ${player.slot + 1}`;
  const suffix = String(addr || '').replace(/[^a-z0-9]/gi, '').slice(-6).toUpperCase();
  return supplied || (suffix ? `Jugador ${suffix}` : 'Jugador');
}

function maskAnswer(value, revealedCount) {
  const chars = Array.from(String(value || ''));
  const answerPositions = [];
  chars.forEach((char, index) => {
    const isLetter = char.toLowerCase() !== char.toUpperCase();
    const isNumber = /[0-9₀₁₂₃₄₅₆₇₈₉]/.test(char);
    if (isLetter || isNumber) answerPositions.push(index);
  });

  const count = Math.min(Math.max(0, revealedCount), answerPositions.length, 3);
  const revealed = new Set();
  for (let i = 0; i < count; i++) {
    const positionIndex = count === 1
      ? 0
      : Math.round(i * (answerPositions.length - 1) / (count - 1));
    revealed.add(answerPositions[positionIndex]);
  }

  return chars.map((char, index) => (
    answerPositions.includes(index) && !revealed.has(index) ? '*' : char
  )).join('');
}

function weekKeyFromTimestamp(timestamp) {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return '';
  const daysSinceMonday = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - daysSinceMonday);
  return date.toISOString().slice(0, 10);
}

function compareText(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function rankedScores(scores) {
  return Object.entries(scores || {}).sort((a, b) =>
    b[1].points - a[1].points || compareText(a[1].name, b[1].name) || compareText(a[0], b[0])
  );
}

function addPoints(state, address, name, points) {
  const scores = { ...state.scores };
  const previous = scores[address] || { name, points: 0 };
  scores[address] = { name, points: previous.points + points };
  const weeklyScores = { ...(state.weeklyScores || {}) };
  const weeklyPrevious = weeklyScores[address] || { name, points: 0 };
  weeklyScores[address] = { name, points: weeklyPrevious.points + points };
  return { scores, weeklyScores };
}

function rolloverWeek(state, nextWeek) {
  // Retain the legacy date marker for replay compatibility, but never award
  // weekly medals or clear cumulative score/ranking data.
  if (!nextWeek || (state.scoreWeek && nextWeek <= state.scoreWeek)) return state;
  return { ...state, scoreWeek: nextWeek };
}

function resetForNewWeek(state, timestamp) {
  // Ignore legacy weeklyReset log entries: they must not clear a round or
  // alter cumulative scores when older room history is replayed.
  return state;
}

function isValidBadgeCycleReset(state, payload) {
  const cycle = String(payload?.cycle || '');
  const dueCycle = latestDueBadgeCycle(payload?._ts);
  const currentCycle = String(state?.badgeCycle || '');
  const expectedCycle = currentCycle ? nextBadgeCycleKey(currentCycle) : cycle;
  const [yearPart, monthPart] = cycle.split('-');
  const year = Number(yearPart);
  const month = Number(monthPart);
  return !!dueCycle && Number.isInteger(year) && String(year).length === 4
    && Number.isInteger(month) && month >= 1 && month <= 12
    && String(month).padStart(2, '0') === monthPart
    && cycle <= dueCycle && cycle === expectedCycle
    && (!currentCycle || cycle > currentCycle);
}

function resetScoreboardState(state, payload) {
  if (!state || payload?.verifiedBadgeCycleReset !== true || payload?.resetScoreboards !== true) return state;
  const cycle = String(payload.cycle || '');
  if (!cycle || (state.scoreResetCycle && String(state.scoreResetCycle) >= cycle)) return state;
  const next = { ...state, scores: {}, scoreResetCycle: cycle };
  if (state.weeklyScores && typeof state.weeklyScores === 'object') next.weeklyScores = {};
  if (state.ranking && typeof state.ranking === 'object') next.ranking = {};
  return next;
}

function resetScoreboardRoomMap(rooms, payload) {
  if (!rooms || typeof rooms !== 'object') return rooms;
  let next = rooms;
  Object.entries(rooms).forEach(([roomId, roomState]) => {
    const reset = resetScoreboardState(roomState, payload);
    if (reset === roomState) return;
    if (next === rooms) next = { ...rooms };
    next[roomId] = reset;
  });
  return next;
}

function isFreshRoomRestart(state, payload, mode) {
  return payload.type === 'triviaFreshStart'
    && payload.mode === mode
    && state.round > 0
    && state.phase !== 'idle'
    && payload.sourceRound === state.round
    && payload.sourceStartedAt === state.startedAt;
}

function resetTriviaRound(state) {
  return { ...state, round: 0, phase: 'idle', questionId: null, startedAt: 0, deadline: 0, startedBy: '', winner: null, lastGuess: null, guesses: [] };
}

// Pure reducer: all shared game changes come from the replayable update log.
function gameReducer(state, payload) {
  if (!payload) return state;
  if (payload.type === 'badgeCycleReset') return resetScoreboardState(state, payload);
  if (payload.type === 'profileDataRestore' && payload.verifiedBackupImport === true) {
    const restored = mergeBackupStats(state, payload.backup?.games?.choice);
    if (!payload.backup?.choiceProfileNames && !payload.backup?.profileColors && !payload.backup?.profileAvatars && !payload.backup?.profileLikes && !payload.backup?.profileLikedBy) return restored;
    return {
      ...restored,
      profileNames: mergeBackupTree(state.profileNames || {}, payload.backup.choiceProfileNames || {}),
      profileColors: mergeBackupTree(state.profileColors || {}, payload.backup.profileColors || {}),
      profileAvatars: mergeBackupTree(state.profileAvatars || {}, payload.backup.profileAvatars || {}),
      profileLikes: mergeBackupTree(state.profileLikes || {}, payload.backup.profileLikes || {}),
      profileLikedBy: mergeBackupTree(state.profileLikedBy || {}, payload.backup.profileLikedBy || {}),
    };
  }
  if (payload.type === 'triviaForceReset') return { ...resetTriviaRound(state), triviaActiva: '' };
  if (payload.type === 'triviaReturnLobby') {
    if (!['resolved', 'timeout'].includes(state.phase) || payload.round !== state.round) return state;
    return { ...state, phase: 'idle', questionId: null, startedAt: 0, startedBy: '', winner: null, lastGuess: null, guesses: [] };
  }
  if (isFreshRoomRestart(state, payload, 'choice')) return resetTriviaRound(state);
  if (payload.type === '__reset__') return INITIAL_STATE;
  if (payload.type === 'triviaActiva') {
    if (!ROOM_TRIVIA_MODES.has(payload.mode)) return state;
    return state.triviaActiva === payload.mode ? state : { ...state, triviaActiva: payload.mode };
  }
  if (payload.type === 'profileName') {
    const senderAddr = String(payload._from || '');
    const profileId = String(payload.profileId || senderAddr);
    if (!senderAddr) return state;
    const requestId = String(payload.requestId || `${senderAddr}:${payload._ts}`);
    const name = String(payload.name || '').trim().replace(/\s+/g, ' ').slice(0, 24);
    const key = normalizeProfileName(name);
    const profileNameChecks = state.profileNameChecks || {};
    const withCheck = (available, extra = {}) => {
      const result = { requestId, available, ...extra };
      return {
        ...state,
        profileNameChecks: {
          ...profileNameChecks,
          [senderAddr]: result,
          ...(profileId !== senderAddr ? { [profileId]: result } : {}),
        },
      };
    };
    if (!name || !key || /^jugador \d+$/.test(key)) return withCheck(false);
    const isOfficialAdminName = normalizeProfileName(name) === normalizeProfileName(OFFICIAL_ADMIN_NICK);
    const isOfficialAdminProfile = profileId === accountIdFromName(OFFICIAL_ADMIN_NICK);
    // P@nd@S keeps a stable canonical account for authentication; its verified
    // admin may choose a different display nickname. Other profiles cannot claim it.
    if (isOfficialAdminName && !isOfficialAdminProfile) return withCheck(false, { name });
    const reservedAdminNameForVerifiedProfile = isOfficialAdminProfile && isOfficialAdminName;
    const taken = !reservedAdminNameForVerifiedProfile && Object.entries(state.profileNames || {}).some(([otherAddr, profile]) => (
      otherAddr !== senderAddr && otherAddr !== profileId && normalizeProfileName(profile?.name) === key
    ));
    if (taken) return withCheck(false, { name });
    const savedNames = { ...(state.profileNames || {}), [senderAddr]: { name } };
    if (profileId !== senderAddr) savedNames[profileId] = { name };
    const result = { requestId, available: true, name, profileId };
    return {
      ...state,
      profileNames: savedNames,
      profileNameChecks: {
        ...profileNameChecks,
        [senderAddr]: result,
        ...(profileId !== senderAddr ? { [profileId]: result } : {}),
      },
    };
  }
  if (payload.type === 'profileLike') {
    const from = payload.profileId || payload._from;
    const target = String(payload.target || '');
    if (!from || !target || target === from) return state;
    const likedBy = state.profileLikedBy || {};
    const currentLikers = likedBy[target] || [];
    if (currentLikers.includes(from)) return state;
    return {
      ...state,
      profileLikedBy: { ...likedBy, [target]: [...currentLikers, from] },
      profileLikes: { ...(state.profileLikes || {}), [target]: (Number(state.profileLikes?.[target]) || 0) + 1 },
    };
  }
  if (payload.type === 'profileColor') {
    const addr = payload.profileId || payload._from;
    const color = normalizeProfileColor(payload.color);
    if (!addr || !color) return state;
    return { ...state, profileColors: { ...state.profileColors, [addr]: color } };
  }
  if (payload.type === 'profileAvatar') {
    const addr = String(payload.profileId || payload._from || '');
    const avatar = String(payload.avatar || '');
    if (!addr || !PROFILE_AVATARS.includes(avatar) || state.profileAvatars?.[addr] === avatar) return state;
    return { ...state, profileAvatars: { ...(state.profileAvatars || {}), [addr]: avatar } };
  }
  if (payload.type === 'weeklyReset') return resetForNewWeek(state, payload._ts);

  if (payload.type === 'startRound') {
    const nextRound = state.round + 1;
    if (state.phase === 'active' || payload.round !== nextRound) return state;
    if (!Number.isInteger(payload.questionId) || payload.questionId < 0 || payload.questionId >= QUESTION_BANK.length) return state;
    state = rolloverWeek(state, weekKeyFromTimestamp(payload._ts));
    return {
      ...state,
      round: payload.round,
      phase: 'active',
      questionId: payload.questionId,
      startedAt: payload._ts,
      startedBy: payload._from || '',
      winner: null,
      lastGuess: null,
      guesses: [],
    };
  }

  if (payload.type === 'answer') {
    if (state.phase !== 'active' || payload.round !== state.round || !payload._from) return state;
    const answerWeek = weekKeyFromTimestamp(payload._ts);
    if (!answerWeek || (state.scoreWeek && answerWeek < state.scoreWeek)) return state;
    state = rolloverWeek(state, answerWeek);
    const elapsed = Math.max(0, payload._ts - state.startedAt);
    if (elapsed >= ROUND_MS) return state;
    const question = QUESTION_BANK[state.questionId];
    const optionIndex = Number(payload.optionIndex);
    if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= question.options.length) return state;
    const correct = optionIndex === question.correctIndex;
    const name = String(payload.name || 'Jugador').slice(0, 40);
    const answerText = String(question.options[optionIndex] || '').trim().slice(0, 120);
    if (!answerText) return state;
    const guess = { id: payload.guessId || `${payload._from}:${payload._ts}`, by: payload._from, name, answer: answerText, correct };
    const guesses = [...state.guesses, guess];

    if (!correct) {
      return { ...state, guesses, lastGuess: { round: state.round, addr: payload._from, name, at: payload._ts } };
    }

    const points = Math.max(1, Math.ceil(100 * (1 - elapsed / ROUND_MS)));
    const { scores, weeklyScores } = addPoints(state, payload._from, name, points);
    return {
      ...state,
      phase: 'resolved',
      scores,
      weeklyScores,
      winner: { addr: payload._from, name, points, answer: question.answer, elapsedMs: elapsed },
      guesses,
      lastGuess: null,
    };
  }

  if (payload.type === 'timeout') {
    if (state.phase !== 'active' || payload.round !== state.round) return state;
    if (payload._ts < state.startedAt + ROUND_MS) return state;
    return { ...state, phase: 'timeout', winner: null };
  }

  return state;
}

const WRITTEN_INITIAL_STATE = {
  roomId: WRITTEN_ROOM_ID,
  round: 0,
  phase: 'idle',
  players: [],
  questionId: null,
  startedAt: 0,
  deadline: 0,
  startedBy: '',
  scores: {},
  weeklyScores: {},
  ranking: {},
  scoreWeek: '',
  resetWeek: '',
  badges: {},
  badgeCounts: {},
  winner: null,
  lastGuess: null,
  guesses: [],
  recentConceptIds: [],
};

function recentWrittenConcepts(state, questionId) {
  const conceptId = Math.floor(Number(questionId) / QUESTIONS_PER_BASE);
  if (!Number.isInteger(conceptId) || conceptId < 0 || conceptId >= BASE_QUESTIONS.length) return state.recentConceptIds || [];
  return [...(Array.isArray(state.recentConceptIds) ? state.recentConceptIds : []), conceptId].slice(-5);
}

function writtenReducer(state, payload) {
  if (!payload) return state;
  if (payload.type === 'badgeCycleReset') return resetScoreboardState(state, payload);
  if (payload.type === 'profileDataRestore' && payload.verifiedBackupImport === true) return mergeBackupStats(state, payload.backup?.games?.written);
  if (payload.type === 'JOIN_TRIVIA') {
    payload = { ...payload, type: 'writtenJoin', name: payload.nombre || payload.name };
  }
  if (payload.roomId && payload.roomId !== WRITTEN_ROOM_ID
    && ['writtenJoin', 'writtenLeave', 'writtenPrune', 'writtenStartRound', 'writtenAnswer', 'writtenTimeout'].includes(payload.type)) return state;
  if (payload.type === 'triviaForceReset') return resetTriviaRound(state);
  if (payload.type === 'triviaReturnLobby') {
    if (!['resolved', 'timeout'].includes(state.phase) || payload.round !== state.round) return state;
    return { ...state, phase: 'idle', questionId: null, startedAt: 0, deadline: 0, startedBy: '', winner: null, lastGuess: null, guesses: [] };
  }
  if (isFreshRoomRestart(state, payload, 'written')) return resetTriviaRound(state);
  if (payload.type === '__reset__') return WRITTEN_INITIAL_STATE;
  if (payload.type === 'weeklyReset') return resetForNewWeek(state, payload._ts);
  if (payload.type === 'writtenJoin') {
    if (!payload._from) return state;
    const name = String(payload.nombre || payload.name || 'Jugador').trim().slice(0, 40) || 'Jugador';
    const players = state.players || [];
    const current = players.find((player) => player.addr === payload._from);
    const nextPlayers = current
      ? (current.name === name ? players : players.map((player) => player.addr === payload._from ? { ...player, name } : player))
      : [...players, { addr: payload._from, name }];
    let nextState = nextPlayers === players ? state : { ...state, players: nextPlayers };

    // The joining update can also start the first idle round. The sender chooses
    // the concrete question; replaying peers therefore all start the same round.
    if (payload.startRound !== true || state.phase !== 'idle'
      || payload.round !== state.round + 1
      || !Number.isInteger(payload.questionId) || payload.questionId < 0
      || payload.questionId >= WRITTEN_QUESTION_BANK.length) return nextState;
    const conceptId = Math.floor(payload.questionId / QUESTIONS_PER_BASE);
    if (payload.questionPolicy === 'avoid-recent-v1'
      && (state.recentConceptIds || []).slice(-5).includes(conceptId)) return nextState;
    nextState = rolloverWeek(nextState, weekKeyFromTimestamp(payload._ts));
    return {
      ...nextState,
      recentConceptIds: recentWrittenConcepts(nextState, payload.questionId),
      round: payload.round,
      phase: 'active',
      questionId: payload.questionId,
      startedAt: payload._ts,
      deadline: payload._ts + ROUND_MS,
      startedBy: payload._from,
      winner: null,
      lastGuess: null,
      guesses: [],
    };
  }
  if (payload.type === 'writtenLeave' || payload.type === 'writtenPrune') {
    if (!payload._from) return state;
    const removals = payload.type === 'writtenLeave'
      ? [payload._from]
      : (Array.isArray(payload.addresses) ? payload.addresses.filter((addr) => addr && addr !== payload._from) : []);
    if (!removals.length || !(state.players || []).some((player) => removals.includes(player.addr))) return state;
    const removed = new Set(removals);
    const players = state.players.filter((player) => !removed.has(player.addr));
    // Leaving only updates the room roster. An active question keeps its
    // original start time and absolute deadline, even when its last player exits.
    if (players.length || state.phase === 'active') return { ...state, players };
    return {
      ...state, players, round: 0, phase: 'idle', questionId: null,
      startedAt: 0, deadline: 0, startedBy: '', winner: null, lastGuess: null, guesses: [],
    };
  }

  if (payload.type === 'writtenStartRound') {
    const nextRound = state.round + 1;
    if (state.phase === 'active' || payload.round !== nextRound) return state;
    if (!Number.isInteger(payload.questionId) || payload.questionId < 0 || payload.questionId >= WRITTEN_QUESTION_BANK.length) return state;
    const conceptId = Math.floor(payload.questionId / QUESTIONS_PER_BASE);
    if (payload.questionPolicy === 'avoid-recent-v1'
      && (state.recentConceptIds || []).slice(-5).includes(conceptId)) return state;
    state = rolloverWeek(state, weekKeyFromTimestamp(payload._ts));
    return {
      ...state,
      recentConceptIds: recentWrittenConcepts(state, payload.questionId),
      round: payload.round,
      phase: 'active',
      questionId: payload.questionId,
      startedAt: payload._ts,
      deadline: payload._ts + ROUND_MS,
      startedBy: payload._from || '',
      winner: null,
      lastGuess: null,
      guesses: [],
    };
  }

  if (payload.type === 'writtenAnswer') {
    if (state.phase !== 'active' || payload.round !== state.round || !payload._from) return state;
    const suppliedElapsed = Number(payload.elapsedMs);
    const elapsed = Number.isFinite(suppliedElapsed) && suppliedElapsed >= 0
      ? Math.floor(suppliedElapsed)
      : Math.max(0, payload._ts - state.startedAt);
    if (elapsed >= ROUND_MS) return state;
    const question = WRITTEN_QUESTION_BANK[state.questionId];
    const answer = String(payload.answer || '').trim().slice(0, 120);
    if (!answer) return state;
    const correct = question.acceptedAnswers.some((accepted) => normalizeAnswer(accepted) === normalizeAnswer(answer));
    const name = String(payload.name || 'Jugador').slice(0, 40);
    const guess = { id: payload.guessId || `${payload._from}:${payload._ts}`, by: payload._from, name, answer, correct };
    const guesses = [...state.guesses, guess];
    if (!correct) return { ...state, guesses, lastGuess: { round: state.round, addr: payload._from, name, at: payload._ts } };

    const answerWeek = weekKeyFromTimestamp(payload._ts);
    if (!answerWeek || (state.scoreWeek && answerWeek < state.scoreWeek)) return state;
    state = rolloverWeek(state, answerWeek);
    const points = Math.max(1, Math.ceil(100 * (1 - elapsed / ROUND_MS)));
    const { scores, weeklyScores } = addPoints(state, payload._from, name, points);
    const ranking = { ...(state.ranking || {}), [payload._from]: Number(weeklyScores[payload._from]?.points) || 0 };
    return {
      ...state,
      phase: 'resolved',
      scores,
      weeklyScores,
      ranking,
      winner: { addr: payload._from, name, points, answer: question.answer, elapsedMs: elapsed },
      guesses,
      lastGuess: null,
    };
  }

  if (payload.type === 'writtenTimeout') {
    if (state.phase !== 'active' || payload.round !== state.round) return state;
    if (payload._ts < (state.deadline || state.startedAt + ROUND_MS)) return state;
    const question = WRITTEN_QUESTION_BANK[state.questionId];
    return { ...state, phase: 'timeout', winner: { answer: question.answer } };
  }

  return state;
}

const WORD_INITIAL_STATE = {
  round: 0,
  phase: 'idle',
  questionId: null,
  startedAt: 0,
  startedBy: '',
  scores: {},
  weeklyScores: {},
  scoreWeek: '',
  resetWeek: '',
  badges: {},
  badgeCounts: {},
  winner: null,
  lastGuess: null,
};

const ORDER_INITIAL_STATE = { ...WORD_INITIAL_STATE };

function restoreGameState(initial, saved) {
  const source = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  const restored = { ...initial, ...source };
  ['scores', 'weeklyScores', 'ranking', 'badges', 'badgeCounts', 'profileColors', 'profileNames', 'profileNameChecks', 'profileLikes', 'profileLikedBy', 'answers'].forEach((key) => {
    if (key in initial && (!restored[key] || typeof restored[key] !== 'object' || Array.isArray(restored[key]))) {
      restored[key] = initial[key];
    }
  });
  ['guesses', 'players', 'categories', 'recentConceptIds'].forEach((key) => {
    if (key in initial && !Array.isArray(restored[key])) restored[key] = initial[key];
  });
  if (!Array.isArray(restored.guesses)) restored.guesses = [];
  return restored;
}

function wordReducer(state, payload) {
  if (!payload) return state;
  if (payload.type === 'badgeCycleReset') return resetScoreboardState(state, payload);
  if (payload.type === 'profileDataRestore' && payload.verifiedBackupImport === true) return mergeBackupStats(state, payload.backup?.games?.word);
  if (payload.type === 'triviaForceReset') return resetTriviaRound(state);
  if (payload.type === 'triviaReturnLobby') {
    if (!['resolved', 'timeout'].includes(state.phase) || payload.round !== state.round) return state;
    return { ...state, phase: 'idle', questionId: null, startedAt: 0, startedBy: '', winner: null, lastGuess: null };
  }
  if (isFreshRoomRestart(state, payload, 'word')) return resetTriviaRound(state);
  if (payload.type === '__reset__') return WORD_INITIAL_STATE;
  if (payload.type === 'weeklyReset') return resetForNewWeek(state, payload._ts);

  if (payload.type === 'wordStartRound') {
    const nextRound = state.round + 1;
    if (state.phase === 'active' || payload.round !== nextRound) return state;
    if (!Number.isInteger(payload.questionId) || payload.questionId < 0 || payload.questionId >= WORD_QUESTION_BANK.length) return state;
    state = rolloverWeek(state, weekKeyFromTimestamp(payload._ts));
    return {
      ...state,
      round: payload.round,
      phase: 'active',
      questionId: payload.questionId,
      startedAt: payload._ts,
      startedBy: payload._from || '',
      winner: null,
      lastGuess: null,
    };
  }

  if (payload.type === 'wordAnswer') {
    if (state.phase !== 'active' || payload.round !== state.round || !payload._from) return state;
    const elapsed = Math.max(0, payload._ts - state.startedAt);
    if (elapsed >= ROUND_MS) return state;
    const question = WORD_QUESTION_BANK[state.questionId];
    const answer = String(payload.answer || '').trim().slice(0, 120);
    if (!answer) return state;
    const name = String(payload.name || 'Jugador').slice(0, 40);
    const correct = normalizeAnswer(answer) === normalizeAnswer(question.answer);
    if (!correct) return { ...state, lastGuess: { round: state.round, addr: payload._from, name, at: payload._ts } };

    state = rolloverWeek(state, weekKeyFromTimestamp(payload._ts));
    const points = elapsed < 20_000 ? 100 : elapsed < 40_000 ? 50 : 25;
    const { scores, weeklyScores } = addPoints(state, payload._from, name, points);
    return {
      ...state,
      phase: 'resolved',
      scores,
      weeklyScores,
      winner: { addr: payload._from, name, points, answer: question.answer, elapsedMs: elapsed },
      lastGuess: null,
    };
  }

  if (payload.type === 'wordTimeout') {
    if (state.phase !== 'active' || payload.round !== state.round) return state;
    if (payload._ts < state.startedAt + ROUND_MS) return state;
    return { ...state, phase: 'timeout', winner: { answer: WORD_QUESTION_BANK[state.questionId].answer } };
  }

  return state;
}

function orderReducer(state, payload) {
  if (!payload) return state;
  if (payload.type === 'badgeCycleReset') return resetScoreboardState(state, payload);
  if (payload.type === 'profileDataRestore' && payload.verifiedBackupImport === true) return mergeBackupStats(state, payload.backup?.games?.order);
  if (payload.type === 'triviaForceReset') return resetTriviaRound(state);
  if (payload.type === 'triviaReturnLobby') {
    if (!['resolved', 'timeout'].includes(state.phase) || payload.round !== state.round) return state;
    return { ...state, phase: 'idle', questionId: null, startedAt: 0, startedBy: '', winner: null, lastGuess: null };
  }
  if (isFreshRoomRestart(state, payload, 'order')) return resetTriviaRound(state);
  if (payload.type === '__reset__') return ORDER_INITIAL_STATE;
  if (payload.type === 'weeklyReset') return resetForNewWeek(state, payload._ts);

  if (payload.type === 'orderStartRound') {
    const nextRound = state.round + 1;
    if (state.phase === 'active' || payload.round !== nextRound) return state;
    if (!Number.isInteger(payload.questionId) || payload.questionId < 0 || payload.questionId >= ORDER_QUESTION_BANK.length) return state;
    state = rolloverWeek(state, weekKeyFromTimestamp(payload._ts));
    return {
      ...state,
      round: payload.round,
      phase: 'active',
      questionId: payload.questionId,
      startedAt: payload._ts,
      startedBy: payload._from || '',
      winner: null,
      lastGuess: null,
    };
  }

  if (payload.type === 'orderAnswer') {
    if (state.phase !== 'active' || payload.round !== state.round || !payload._from) return state;
    const elapsed = Math.max(0, payload._ts - state.startedAt);
    if (elapsed >= ROUND_MS) return state;
    const question = ORDER_QUESTION_BANK[state.questionId];
    const answer = String(payload.answer || '').trim().slice(0, 120);
    if (!answer) return state;
    const name = String(payload.name || 'Jugador').slice(0, 40);
    if (normalizeAnswer(answer) !== normalizeAnswer(question.answer)) {
      return { ...state, lastGuess: { round: state.round, addr: payload._from, name, at: payload._ts } };
    }

    state = rolloverWeek(state, weekKeyFromTimestamp(payload._ts));
    const points = elapsed < 20_000 ? 100 : elapsed < 40_000 ? 50 : 25;
    const { scores, weeklyScores } = addPoints(state, payload._from, name, points);
    return {
      ...state,
      phase: 'resolved',
      scores,
      weeklyScores,
      winner: { addr: payload._from, name, points, answer: question.answer, elapsedMs: elapsed },
      lastGuess: null,
    };
  }

  if (payload.type === 'orderTimeout') {
    if (state.phase !== 'active' || payload.round !== state.round) return state;
    if (payload._ts < state.startedAt + ROUND_MS) return state;
    return { ...state, phase: 'timeout', winner: { answer: ORDER_QUESTION_BANK[state.questionId].answer } };
  }

  return state;
}

const SIMON_INITIAL_STATE = {
  roomId: SIMON_ROOM_ID,
  salaSimonGlobal: { jugadores: [], cola: [] },
  phase: 'lobby',
  matchId: '',
  players: [],
  mode: '',
  startingPlayer: '',
  rolls: {},
  rollTie: false,
  rollRevealEndsAt: 0,
  round: 0,
  activePlayer: null,
  sequence: [],
  previewEndsAt: 0,
  deadline: 0,
  wins: {},
  hearts: {},
  scores: {},
  weeklyScores: {},
  badgeCounts: {},
  scoreWeek: '',
  cooldowns: {},
  lastMatchWinner: null,
  winnerReplays: 0,
  result: null,
  champion: null,
  rulesVersion: 1,
};

function finishSimonMatch(state, champion, timestamp) {
  const cooldowns = { ...(state.cooldowns || {}) };
  let winnerReplays = champion && champion === state.lastMatchWinner
    ? (Number(state.winnerReplays) || 0) + 1
    : 0;
  if (champion && winnerReplays >= SIMON_MAX_REPLAYS) {
    cooldowns[champion] = Math.max(Number(cooldowns[champion]) || 0, (Number(timestamp) || 0) + SIMON_COOLDOWN_MS);
    winnerReplays = 0;
  }
  return {
    ...state,
    phase: 'complete',
    champion: champion || null,
    cooldowns,
    lastMatchWinner: champion || null,
    winnerReplays: champion ? winnerReplays : 0,
    deadline: 0,
    previewEndsAt: 0,
    rollRevealEndsAt: 0,
  };
}

function awardSimonMatchPoints(state, championAddr) {
  const champion = state.players.find((player) => player.addr === championAddr);
  if (!champion || state.result?.matchAward) return state;
  const { scores, weeklyScores } = addPoints(state, championAddr, champion.name, 100);
  return {
    ...state,
    scores,
    weeklyScores,
    result: { ...(state.result || {}), points: 200, matchAward: true },
  };
}

function resolveSimonRound(state, winnerAddr, loserAddr, reason, timestamp) {
  const winner = state.players.find((player) => player.addr === winnerAddr);
  if (!winner) return state;
  const wins = { ...state.wins, [winnerAddr]: (Number(state.wins[winnerAddr]) || 0) + 1 };
  const hearts = { ...state.hearts };
  if (loserAddr && reason !== 'correcta') hearts[loserAddr] = Math.max(0, (Number(hearts[loserAddr]) || 0) - 1);
  const next = {
    ...state,
    phase: 'roundResult',
    wins,
    hearts,
    deadline: 0,
    previewEndsAt: 0,
    result: { winner: winnerAddr, loser: loserAddr || null, reason, round: state.round, points: 0, matchAward: false },
  };
  const loserOutOfLives = !!loserAddr && (Number(hearts[loserAddr]) || 0) <= 0;
  if ((Number(wins[winnerAddr]) || 0) >= 3 || loserOutOfLives) {
    return finishSimonMatch(awardSimonMatchPoints(next, winnerAddr), winnerAddr, timestamp);
  }
  if (state.round >= 5) {
    const [first, second] = state.players;
    const firstWins = Number(wins[first.addr]) || 0;
    const secondWins = Number(wins[second.addr]) || 0;
    const championAddr = firstWins > secondWins ? first.addr : secondWins > firstWins ? second.addr : null;
    const completed = championAddr && (Number(wins[championAddr]) || 0) >= 3
      ? awardSimonMatchPoints(next, championAddr)
      : next;
    return finishSimonMatch(completed, championAddr, timestamp);
  }
  return next;
}

function simonReducer(state, payload) {
  if (!payload) return state;
  if (payload.type === 'badgeCycleReset') return resetScoreboardState(state, payload);
  if (String(payload.type || '').startsWith('simon') && payload.roomId && payload.roomId !== (state.roomId || SIMON_ROOM_ID)) return state;
  if (payload.type === '__reset__') return SIMON_INITIAL_STATE;
  if (payload.type === 'simonRoomJoin') {
    const addr = payload._from;
    if (!addr) return state;
    const name = String(payload.name || 'Jugador').trim().slice(0, 40) || 'Jugador';
    const salaSimonGlobal = state.salaSimonGlobal || { jugadores: [], cola: [] };
    const jugadores = salaSimonGlobal.jugadores || [];
    const current = jugadores.find((player) => player.addr === addr);
    if (current?.name === name) return state;
    return {
      ...state,
      roomId: payload.roomId || state.roomId || SIMON_ROOM_ID,
      salaSimonGlobal: {
        ...salaSimonGlobal,
        jugadores: current
          ? jugadores.map((player) => player.addr === addr ? { ...player, name } : player)
          : [...jugadores, { addr, name }],
      },
    };
  }
  if (payload.type === 'simonRoomLeave') {
    const salaSimonGlobal = state.salaSimonGlobal || { jugadores: [], cola: [] };
    if (!payload._from || !salaSimonGlobal.jugadores.some((player) => player.addr === payload._from)) return state;
    return {
      ...state,
      salaSimonGlobal: {
        jugadores: salaSimonGlobal.jugadores.filter((player) => player.addr !== payload._from),
        cola: salaSimonGlobal.cola.filter((player) => player.addr !== payload._from),
      },
    };
  }
  if (payload.type === 'weeklyReset') return state;
  if (payload.type === 'simonQueueJoin') {
    const addr = payload._from;
    if (!addr || !String(payload.name || '').trim()) return state;
    if ((Number(state.cooldowns?.[addr]) || 0) > payload._ts) return state;
    const salaSimonGlobal = state.salaSimonGlobal || { jugadores: [], cola: [] };
    const jugadores = salaSimonGlobal.jugadores || [];
    const cola = salaSimonGlobal.cola || [];
    if (cola.some((player) => player.addr === addr)) return state;
    if (['rolling', 'reroll', 'rollReveal', 'choosing', 'preview', 'active', 'roundResult'].includes(state.phase) && state.players.some((player) => player.addr === addr)) return state;
    const name = String(payload.name).trim().slice(0, 40);
    const cooldowns = { ...(state.cooldowns || {}) };
    delete cooldowns[addr];
    return {
      ...state,
      roomId: payload.roomId || state.roomId || SIMON_ROOM_ID,
      salaSimonGlobal: {
        jugadores: jugadores.some((player) => player.addr === addr) ? jugadores : [...jugadores, { addr, name }],
        cola: [...cola, { addr, name }],
      },
      cooldowns,
    };
  }
  if (payload.type === 'simonQueueLeave') {
    const salaSimonGlobal = state.salaSimonGlobal || { jugadores: [], cola: [] };
    if (!payload._from || !salaSimonGlobal.cola.some((player) => player.addr === payload._from)) return state;
    return {
      ...state,
      salaSimonGlobal: {
        ...salaSimonGlobal,
        cola: salaSimonGlobal.cola.filter((player) => player.addr !== payload._from),
      },
    };
  }
  if (payload.type === 'simonAbandon') {
    const addr = String(payload._from || '');
    if (!addr || !['rolling', 'reroll', 'rollReveal', 'choosing', 'preview', 'active', 'roundResult'].includes(state.phase)
      || (payload.matchId && payload.matchId !== state.matchId)) return state;
    const quitter = state.players.find((player) => player.addr === addr);
    const opponent = state.players.find((player) => player.addr !== addr);
    if (!quitter || !opponent) return state;
    const salaSimonGlobal = state.salaSimonGlobal || { jugadores: [], cola: [] };
    const nextRoom = {
      ...salaSimonGlobal,
      jugadores: (salaSimonGlobal.jugadores || []).filter((player) => player.addr !== addr),
      cola: (salaSimonGlobal.cola || []).filter((player) => player.addr !== addr),
    };
    const { scores, weeklyScores } = addPoints(state, opponent.addr, opponent.name, 50);
    const abandonmentResult = { winner: opponent.addr, loser: addr, reason: 'abandono', round: state.round, points: 50 };
    const completed = finishSimonMatch({
      ...state,
      salaSimonGlobal: nextRoom,
      scores,
      weeklyScores,
      result: abandonmentResult,
    }, opponent.addr, payload._ts);
    return { ...completed, result: abandonmentResult };
  }
  if (payload.type === 'simonYieldSeat') {
    if (state.phase !== 'complete' || payload.matchId !== state.matchId || payload._from !== state.champion) return state;
    return {
      ...state,
      phase: 'lobby', matchId: '', players: [], mode: '', startingPlayer: '', rolls: {}, rollTie: false, round: 0, activePlayer: null,
      sequence: [], previewEndsAt: 0, deadline: 0, wins: {}, hearts: {}, result: null, champion: null,
      lastMatchWinner: null, winnerReplays: 0,
    };
  }
  if (payload.type === 'simonStart') {
    const players = Array.isArray(payload.players) ? payload.players : [];
    const salaSimonGlobal = state.salaSimonGlobal || { jugadores: [], cola: [] };
    const cola = salaSimonGlobal.cola || [];
    if (!['lobby', 'complete'].includes(state.phase) || !payload.matchId
      || players.length !== 2 || !players[0]?.addr || !players[1]?.addr || players[0].addr === players[1].addr
      || !players.some((player) => player.addr === payload._from)
      || cola.length < 2
      || players[0].addr !== cola[0].addr || players[1].addr !== cola[1].addr
      || players.some((player) => (Number(state.cooldowns?.[player.addr]) || 0) > payload._ts)) return state;
    return {
      ...state, phase: 'rolling', matchId: payload.matchId,
      rulesVersion: Number(payload.rulesVersion) >= 3 ? 3 : Number(payload.rulesVersion) >= 2 ? 2 : 1,
      salaSimonGlobal: { ...salaSimonGlobal, cola: cola.slice(2) },
      players: players.map((player) => ({ addr: player.addr, name: String(player.name || 'Jugador').slice(0, 40) })),
      mode: '', startingPlayer: '', rolls: {}, rollTie: false, rollRevealEndsAt: 0, round: 0, activePlayer: null, sequence: [],
      previewEndsAt: 0, deadline: 0, wins: { [players[0].addr]: 0, [players[1].addr]: 0 },
      hearts: { [players[0].addr]: 3, [players[1].addr]: 3 }, result: null, champion: null,
    };
  }
  if (payload.type === 'simonRoll') {
    const addr = payload._from;
    const value = Number(payload.value);
    if (!['rolling', 'reroll'].includes(state.phase) || payload.matchId !== state.matchId
      || !state.players.some((player) => player.addr === addr) || !Number.isInteger(value) || value < 1 || value > 6
      || Number.isInteger(state.rolls?.[addr])) return state;
    const rolls = { ...(state.rolls || {}), [addr]: value };
    if (!state.players.every((player) => Number.isInteger(rolls[player.addr]))) {
      return { ...state, phase: state.phase, rolls, rollTie: false, rollRevealEndsAt: 0 };
    }
    const rollTie = rolls[state.players[0].addr] === rolls[state.players[1].addr];
    return {
      ...state,
      phase: 'rollReveal',
      rolls,
      rollTie,
      rollRevealEndsAt: (Number(payload._ts) || 0) + 5_000,
    };
  }
  if (payload.type === 'simonRollContinue') {
    if (state.phase !== 'rollReveal' || payload.matchId !== state.matchId
      || !state.players.some((player) => player.addr === payload._from)
      || !Number(state.rollRevealEndsAt) || Number(payload._ts) < Number(state.rollRevealEndsAt)) return state;
    return {
      ...state,
      phase: state.rollTie ? 'reroll' : 'choosing',
      rolls: state.rollTie ? {} : state.rolls,
      rollTie: state.rollTie,
      rollRevealEndsAt: 0,
    };
  }
  if (payload.type === 'simonChooseMode') {
    const modeItems = SIMON_MODE_ITEMS[payload.mode];
    const rolls = state.rolls || {};
    const [first, second] = state.players;
    const chooser = Number(rolls?.[first?.addr]) > Number(rolls?.[second?.addr]) ? first?.addr : second?.addr;
    const chainRules = Number(state.rulesVersion) >= 2;
    const validSequence = chainRules
      ? (!Array.isArray(payload.sequence) || payload.sequence.length === 0)
      : Array.isArray(payload.sequence) && payload.sequence.length === 1 && modeItems?.includes(payload.sequence[0]);
    if (state.phase !== 'choosing' || payload.matchId !== state.matchId || payload._from !== chooser
      || !modeItems || !validSequence) return state;
    if (chainRules) {
      // In the two-player chain mode, player 1 starts by choosing the first key.
      // After that, each turn repeats the whole chain and appends one new key.
      return {
        ...state, phase: 'active', mode: payload.mode, round: 1, startingPlayer: chooser, activePlayer: chooser,
        sequence: [], previewEndsAt: 0, deadline: (Number(payload._ts) || 0) + SIMON_CHAIN_TURN_MS,
        rollRevealEndsAt: 0, result: null,
      };
    }
    return {
      ...state, phase: 'preview', mode: payload.mode, round: 1, startingPlayer: chooser, activePlayer: chooser,
      sequence: payload.sequence.slice(), previewEndsAt: payload._ts + payload.sequence.length * SIMON_PREVIEW_STEP_MS,
      deadline: 0, rollRevealEndsAt: 0, result: null,
    };
  }
  if (payload.type === 'simonBegin') {
    if (state.phase !== 'preview' || payload.matchId !== state.matchId || payload.round !== state.round
      || !state.players.some((player) => player.addr === payload._from) || payload._ts < state.previewEndsAt) return state;
    const turnMs = Number(state.rulesVersion) >= 2 ? SIMON_CHAIN_TURN_MS : SIMON_TURN_MS;
    return { ...state, phase: 'active', deadline: payload._ts + turnMs, previewEndsAt: 0, rollRevealEndsAt: 0 };
  }
  if (payload.type === 'simonSubmit') {
    if (state.phase !== 'active' || payload.matchId !== state.matchId || payload.round !== state.round
      || payload._from !== state.activePlayer || !Array.isArray(payload.answer)
      || payload.answer.length < 1 || payload.answer.length > state.sequence.length + 1
      || !payload.answer.every((item) => SIMON_MODE_ITEMS[state.mode]?.includes(item))) return state;
    const chainRules = Number(state.rulesVersion) >= 2;
    if (chainRules) {
      const mismatch = payload.answer.slice(0, state.sequence.length)
        .some((item, index) => item !== state.sequence[index]);
      const hasAddedKey = payload.answer.length === state.sequence.length + 1;
      if (!mismatch && !hasAddedKey) return state;
      if (mismatch) {
        const opponent = state.players.find((player) => player.addr !== payload._from);
        return resolveSimonRound(state, opponent?.addr, payload._from, 'incorrecta', payload._ts);
      }
      const nextPlayer = state.players.find((player) => player.addr !== payload._from);
      if (!nextPlayer) return state;
      return {
        ...state,
        sequence: [...state.sequence, payload.answer[state.sequence.length]],
        activePlayer: nextPlayer.addr,
        deadline: (Number(payload._ts) || 0) + SIMON_CHAIN_TURN_MS,
        previewEndsAt: 0,
      };
    }
    const wrong = payload.answer.some((color, index) => color !== state.sequence[index]);
    if (wrong) {
      const opponent = state.players.find((player) => player.addr !== payload._from);
      return resolveSimonRound(state, opponent?.addr, payload._from, 'incorrecta', payload._ts);
    }
    if (payload.answer.length !== state.sequence.length) return state;
    return resolveSimonRound(state, payload._from, state.players.find((player) => player.addr !== payload._from)?.addr, 'correcta', payload._ts);
  }
  if (payload.type === 'simonTimeout') {
    if (state.phase !== 'active' || payload.matchId !== state.matchId || payload.round !== state.round
      || !state.players.some((player) => player.addr === payload._from) || payload._ts < state.deadline) return state;
    const opponent = state.players.find((player) => player.addr !== state.activePlayer);
    return resolveSimonRound(state, opponent?.addr, state.activePlayer, 'tiempo', payload._ts);
  }
  if (payload.type === 'simonNextRound') {
    const chainRules = Number(state.rulesVersion) >= 2;
    const validSequence = Array.isArray(payload.sequence)
      && (chainRules
        ? payload.sequence.length === 0
        : payload.sequence.length === payload.round
          && state.sequence.every((item, index) => payload.sequence[index] === item)
          && SIMON_MODE_ITEMS[state.mode]?.includes(payload.sequence[payload.sequence.length - 1]));
    if (state.phase !== 'roundResult' || payload.matchId !== state.matchId || payload.round !== state.round + 1
      || !state.players.some((player) => player.addr === payload._from) || !validSequence) return state;
    const previewStep = chainRules ? SIMON_CHAIN_PREVIEW_STEP_MS : SIMON_PREVIEW_STEP_MS;
    return {
      ...state, phase: 'preview', round: payload.round,
      activePlayer: state.players.find((player) => player.addr !== state.activePlayer)?.addr || state.startingPlayer || state.players[0].addr,
      ...(chainRules ? {} : { hearts: Object.fromEntries(state.players.map((player) => [player.addr, 3])) }),
      sequence: chainRules ? [] : payload.sequence.slice(), previewEndsAt: (Number(payload._ts) || 0) + payload.sequence.length * previewStep,
      deadline: 0, rollRevealEndsAt: 0, result: null,
    };
  }
  return state;
}

function admitStopWaitlist(state) {
  if (!['lobby', 'result'].includes(state.phase) || !Array.isArray(state.turnQueue) || !state.turnQueue.length) return state;
  const players = [...(state.players || [])];
  const turnQueue = [];
  for (const queued of state.turnQueue) {
    if (!queued?.addr || players.some((player) => player.addr === queued.addr)) continue;
    if (players.length < 5) players.push({ addr: queued.addr, name: String(queued.name || 'Jugador').trim().slice(0, 40) || 'Jugador' });
    else turnQueue.push(queued);
  }
  return players.length === (state.players || []).length && turnQueue.length === state.turnQueue.length
    ? state : { ...state, players, turnQueue };
}

function finishStopRound(state, reason, timestamp = 0) {
  const roundResults = state.players.map((player) => {
    const values = state.answers?.[player.addr]?.values || {};
    const breakdown = {};
    let points = 0;
    state.categories.forEach((category) => {
      const answer = String(values[category] || '').trim().slice(0, 80);
      const answerStatus = stopAnswerStatus(category, answer, state.letter);
      if (answerStatus === 'empty' || answerStatus === 'wrong-letter') {
        breakdown[category] = { answer, points: 0 };
        return;
      }
      const otherPlayers = state.players.filter((other) => other.addr !== player.addr);
      const voteRecord = state.answerVotes?.[player.addr]?.[category];
      const matchingVotes = voteRecord?.answer === answer ? voteRecord : {};
      const voters = [...new Set(matchingVotes.voters || [])]
        .filter((addr) => otherPlayers.some((other) => other.addr === addr));
      const accepters = [...new Set(matchingVotes.accepters || [])]
        .filter((addr) => otherPlayers.some((other) => other.addr === addr));
      const votesNeeded = Math.floor(otherPlayers.length / 2) + 1;
      if (answerStatus === 'unknown') {
        if (otherPlayers.length === 0 || (accepters.length < votesNeeded && voters.length < votesNeeded)) {
          breakdown[category] = { answer, points: 0, unrecognized: true, acceptVotes: accepters.length, rejectVotes: voters.length, votesNeeded };
          return;
        }
        if (voters.length >= votesNeeded) {
          breakdown[category] = { answer, points: 0, rejected: true, rejectVotes: voters.length, votesNeeded };
          return;
        }
      }
      const normalized = normalizeAnswer(answer);
      const repeated = state.players.some((other) => {
        if (other.addr === player.addr) return false;
        const otherAnswer = String(state.answers?.[other.addr]?.values?.[category] || '').trim().slice(0, 80);
        const otherStatus = stopAnswerStatus(category, otherAnswer, state.letter);
        if (normalizeAnswer(otherAnswer) !== normalized || !['valid', 'unknown'].includes(otherStatus)) return false;
        if (otherStatus === 'valid') return true;
        const otherEligible = state.players.filter((voter) => voter.addr !== other.addr);
        const otherVotes = state.answerVotes?.[other.addr]?.[category];
        const otherAccepters = otherVotes?.answer === otherAnswer
          ? [...new Set(otherVotes.accepters || [])].filter((addr) => otherEligible.some((voter) => voter.addr === addr))
          : [];
        return otherEligible.length > 0 && otherAccepters.length >= Math.floor(otherEligible.length / 2) + 1;
      });
      const earned = answerStatus === 'valid' ? 100 : repeated ? 50 : 100;
      breakdown[category] = {
        answer, points: earned, votes: voters.length, votesNeeded,
        ...(answerStatus === 'unknown' ? { accepted: true, acceptVotes: accepters.length } : {}),
      };
      points += earned;
    });
    return { addr: player.addr, name: player.name, points, breakdown };
  });
  const scores = { ...(state.scores || {}) };
  const ranking = { ...(state.ranking || {}) };
  roundResults.forEach((entry) => {
    const previous = scores[entry.addr] || { name: entry.name, points: 0 };
    scores[entry.addr] = { name: entry.name, points: (Number(previous.points) || 0) + entry.points };
    if (entry.points > 0) {
      const ranked = ranking[entry.addr] || { name: entry.name, points: 0 };
      ranking[entry.addr] = { name: entry.name, points: (Number(ranked.points) || 0) + entry.points };
    }
  });
  return admitStopWaitlist({ ...state, phase: 'result', deadline: 0, reviewDeadline: 0, scores, ranking, result: { reason, players: roundResults, completedAt: Number(timestamp) || 0 } });
}

function stopReducer(state, payload) {
  if (!payload) return state;
  if (payload.type === 'badgeCycleReset') return resetScoreboardState(state, payload);
  const roomId = STOP_ROOM_IDS.includes(payload.roomId) ? payload.roomId : (state.roomId || STOP_ROOM_ID);
  if (payload.type === '__reset__') return { ...STOP_INITIAL_STATE, roomId };
  if (!STOP_ROOM_IDS.includes(roomId)) return state;
  if (state.roomId !== roomId) state = { ...STOP_INITIAL_STATE, ...state, roomId };
  if (payload.type === 'stopJoin') {
    const addr = payload._from;
    if (!addr || state.players.some((player) => player.addr === addr)) return state;
    const name = String(payload.name || 'Jugador').trim().slice(0, 40) || 'Jugador';
    const queue = Array.isArray(state.turnQueue) ? state.turnQueue : [];
    if (queue.some((player) => player.addr === addr)) return state;
    if (['active', 'review'].includes(state.phase) || state.players.length >= 5) {
      return { ...state, turnQueue: [...queue, { addr, name }] };
    }
    return admitStopWaitlist({ ...state, players: [...state.players, { addr, name }] });
  }
  if (payload.type === 'stopQueueLeave') {
    if (!payload._from || !(state.turnQueue || []).some((player) => player.addr === payload._from)) return state;
    return { ...state, turnQueue: state.turnQueue.filter((player) => player.addr !== payload._from) };
  }
  if (payload.type === 'stopLeave') {
    if (['active', 'review'].includes(state.phase) || !state.players.some((player) => player.addr === payload._from)) return state;
    return admitStopWaitlist({ ...state, players: state.players.filter((player) => player.addr !== payload._from) });
  }
  if (payload.type === 'stopAbandon') {
    const addr = String(payload._from || '');
    const isPlayer = !!addr && (state.players || []).some((player) => player.addr === addr);
    const turnQueue = (state.turnQueue || []).filter((player) => player.addr !== addr);
    if (!addr) return state;
    if (!isPlayer) return turnQueue.length === (state.turnQueue || []).length ? state : { ...state, turnQueue };
    const players = (state.players || []).filter((player) => player.addr !== addr);
    if (!['active', 'review'].includes(state.phase)) {
      return admitStopWaitlist({ ...state, players, turnQueue }, Number(payload._ts) || 0);
    }
    const answers = { ...(state.answers || {}) };
    delete answers[addr];
    const answerVotes = {};
    Object.entries(state.answerVotes || {}).forEach(([target, categories]) => {
      if (target === addr) return;
      const keptVotes = {};
      Object.entries(categories || {}).forEach(([category, record]) => {
        const voters = (record?.voters || []).filter((voter) => voter !== addr);
        if (voters.length) keptVotes[category] = { ...record, voters };
      });
      if (Object.keys(keptVotes).length) answerVotes[target] = keptVotes;
    });
    const next = { ...state, players, turnQueue, answers, answerVotes };
    if (!players.length) {
      return admitStopWaitlist({
        ...next, phase: 'lobby', deadline: 0, reviewDeadline: 0, reviewReason: '',
        answers: {}, answerVotes: {}, result: null,
      }, Number(payload._ts) || 0);
    }
    const finished = finishStopRound(next, 'abandon', Number(payload._ts) || 0);
    const winners = players.map((player) => ({ addr: player.addr, name: player.name }));
    return {
      ...finished,
      result: { ...(finished.result || {}), reason: 'abandon', winners, abandoned: addr },
    };
  }
  if (payload.type === 'stopCategory') {
    if (['active', 'review'].includes(state.phase) || !state.players.some((player) => player.addr === payload._from)
      || !STOP_CATEGORIES.includes(payload.category)) return state;
    const categories = state.categories.includes(payload.category)
      ? state.categories.filter((category) => category !== payload.category)
      : [...state.categories, payload.category];
    return { ...state, categories: STOP_CATEGORIES.filter((category) => categories.includes(category)) };
  }
  if (payload.type === 'stopStart') {
    state = admitStopWaitlist(state, Number(payload._ts) || 0);
    const nextRound = state.phase === 'result'
      ? (state.round >= 5 ? 1 : state.round + 1)
      : state.round === 0 ? 1 : state.round + 1;
    if (!['lobby', 'result'].includes(state.phase) || !state.players.some((player) => player.addr === payload._from)
      || state.players.length < 2 || !state.categories.length || payload.round !== nextRound
      || !STOP_LETTERS.includes(payload.letter)) return state;
    return {
      ...state, phase: 'active', round: nextRound, letter: payload.letter,
      startedAt: payload._ts, deadline: payload._ts + STOP_ROUND_MS,
      reviewDeadline: 0, reviewReason: '', answers: {}, answerVotes: {}, reviewSubmitted: {}, reviewed: {},
      scores: state.phase === 'result' && state.round >= 5 ? {} : (state.scores || {}),
      ranking: state.ranking || {}, result: null,
    };
  }
  if (payload.type === 'stopAnswers') {
    if (!['active', 'review'].includes(state.phase) || !state.players.some((player) => player.addr === payload._from)) return state;
    const values = {};
    state.categories.forEach((category) => {
      values[category] = String(payload.values?.[category] || '').trim().slice(0, 80);
    });
    const previousValues = state.answers?.[payload._from]?.values || {};
    let answerVotes = state.answerVotes || {};
    let playerVotes = answerVotes[payload._from];
    state.categories.forEach((category) => {
      const previousAnswer = String(previousValues[category] || '').trim().slice(0, 80);
      if (previousAnswer === values[category] || !playerVotes?.[category]) return;
      if (answerVotes === state.answerVotes) answerVotes = { ...answerVotes };
      if (playerVotes === answerVotes[payload._from]) playerVotes = { ...playerVotes };
      delete playerVotes[category];
    });
    if (playerVotes && Object.keys(playerVotes).length === 0) {
      if (answerVotes === state.answerVotes) answerVotes = { ...answerVotes };
      delete answerVotes[payload._from];
    } else if (playerVotes) {
      if (answerVotes === state.answerVotes) answerVotes = { ...answerVotes };
      answerVotes[payload._from] = playerVotes;
    }
    return {
      ...state,
      answers: { ...state.answers, [payload._from]: { values } },
      answerVotes,
      ...(state.phase === 'review' ? { reviewSubmitted: { ...(state.reviewSubmitted || {}), [payload._from]: true } } : {}),
    };
  }
  if (payload.type === 'stopVote') {
    const voter = String(payload._from || '');
    const targetAddr = String(payload.targetAddr || '');
    const category = String(payload.category || '');
    if (state.phase !== 'review' || payload.round !== state.round
      || !state.players.some((player) => player.addr === voter)
      || !targetAddr || targetAddr === voter
      || !state.players.some((player) => player.addr === targetAddr)
      || !state.categories.includes(category)
      ) return state;
    const answer = String(state.answers?.[targetAddr]?.values?.[category] || '').trim().slice(0, 80);
    const answerStatus = stopAnswerStatus(category, answer, state.letter);
    if (!answer || answerStatus !== 'unknown') return state;
    const decision = payload.decision === 'reject' ? 'reject' : 'accept';
    const answerVotes = state.answerVotes || {};
    const playerVotes = answerVotes[targetAddr] || {};
    const current = playerVotes[category];
    const matching = current?.answer === answer ? current : {};
    const voters = [...new Set(matching.voters || [])];
    const accepters = [...new Set(matching.accepters || [])];
    const selectedVotes = decision === 'accept' ? accepters : voters;
    const otherVotes = decision === 'accept' ? voters : accepters;
    const alreadyVoted = selectedVotes.includes(voter);
    let nextSelected;
    let nextOther;
    if (payload.active === true) {
      if (alreadyVoted && !otherVotes.includes(voter)) return state;
      nextSelected = alreadyVoted ? selectedVotes : [...selectedVotes, voter];
      nextOther = otherVotes.filter((addr) => addr !== voter);
    } else {
      if (!alreadyVoted) return state;
      nextSelected = selectedVotes.filter((addr) => addr !== voter);
      nextOther = otherVotes;
    }
    const nextRecord = decision === 'accept'
      ? { answer, voters: nextOther, accepters: nextSelected }
      : { answer, voters: nextSelected, accepters: nextOther };
    const nextPlayerVotes = { ...playerVotes };
    if (nextRecord.voters.length || nextRecord.accepters.length) nextPlayerVotes[category] = nextRecord;
    else delete nextPlayerVotes[category];
    const nextAnswerVotes = { ...answerVotes };
    if (Object.keys(nextPlayerVotes).length) nextAnswerVotes[targetAddr] = nextPlayerVotes;
    else delete nextAnswerVotes[targetAddr];
    return { ...state, answerVotes: nextAnswerVotes };
  }
  if (payload.type === 'stopCall') {
    if (state.phase !== 'active' || payload.round !== state.round || !state.players.some((player) => player.addr === payload._from)) return state;
    const previousValues = state.answers?.[payload._from]?.values || {};
    const values = {};
    state.categories.forEach((category) => {
      values[category] = String(payload.values?.[category] ?? previousValues[category] ?? '').trim().slice(0, 80);
    });
    if (!state.categories.length || !state.categories.every((category) => String(values[category] || '').trim())) return state;
    const reason = Number(payload._ts) >= Number(state.deadline) ? 'timeout' : 'stop';
    return {
      ...state,
      phase: 'review', reviewReason: reason, reviewDeadline: 0, deadline: 0,
      answers: { ...(state.answers || {}), [payload._from]: { values } },
      reviewSubmitted: { [payload._from]: true }, reviewed: {},
    };
  }
  if (payload.type === 'stopTimeout') {
    if (state.phase !== 'active' || payload.round !== state.round || payload._ts < state.deadline
      || !state.players.some((player) => player.addr === payload._from)) return state;
    return { ...state, phase: 'review', reviewReason: 'timeout', reviewDeadline: 0, deadline: 0, reviewSubmitted: {}, reviewed: {} };
  }
  if (payload.type === 'stopReviewDone') {
    const addr = String(payload._from || '');
    if (state.phase !== 'review' || payload.round !== state.round
      || !state.players.some((player) => player.addr === addr) || state.reviewed?.[addr] === true
      || !(state.players || []).every((player) => state.reviewSubmitted?.[player.addr] === true)
      || !stopPlayerReviewComplete(state, addr)) return state;
    return { ...state, reviewed: { ...(state.reviewed || {}), [addr]: true } };
  }
  if (payload.type === 'stopAdvance') {
    const addr = String(payload._from || '');
    if (state.phase !== 'review' || payload.round !== state.round
      || !state.players.some((player) => player.addr === addr)
      || !state.players.length || !state.players.every((player) => state.reviewed?.[player.addr] === true)) return state;
    const timestamp = Number(payload._ts) || 0;
    const settled = finishStopRound(state, state.reviewReason || 'timeout', timestamp);
    return {
      ...settled,
      phase: 'result',
      deadline: 0,
      reviewDeadline: 0,
      result: { ...(settled.result || {}), final: state.round >= 5, completedAt: timestamp },
    };
  }
  if (payload.type === 'stopReviewTimeout') return state;
  return state;
}

// STOP's solo mode uses the same scoring rules but a private, local-only reducer.
function soloStopReducer(state, payload) {
  if (!payload) return state;
  if (payload.type === 'soloStopReset') return { ...STOP_INITIAL_STATE, categories: STOP_CATEGORIES.slice(), scores: state.scores || {} };
  if (payload.type === 'soloStopJoin') {
    const addr = String(payload.addr || '');
    if (!addr || state.phase === 'active') return state;
    const name = String(payload.name || 'Jugador').trim().slice(0, 40) || 'Jugador';
    return { ...state, players: [{ addr, name }] };
  }
  if (payload.type === 'soloStopLeave') {
    if (state.phase === 'active') return state;
    return { ...state, players: [], answers: {}, result: null, phase: 'lobby' };
  }
  if (payload.type === 'soloStopAbandon') {
    return { ...STOP_INITIAL_STATE, categories: STOP_CATEGORIES.slice(), scores: state.scores || {} };
  }
  if (payload.type === 'soloStopCategory') {
    if (state.phase === 'active' || !state.players.length || !STOP_CATEGORIES.includes(payload.category)) return state;
    const categories = state.categories.includes(payload.category)
      ? state.categories.filter((category) => category !== payload.category)
      : [...state.categories, payload.category];
    return { ...state, categories: STOP_CATEGORIES.filter((category) => categories.includes(category)) };
  }
  if (payload.type === 'soloStopStart') {
    const nextRound = state.phase === 'result' || state.round === 0 ? 1 : state.round + 1;
    if (!['lobby', 'result'].includes(state.phase) || !state.players.length || !state.categories.length
      || payload.round !== nextRound || !STOP_LETTERS.includes(payload.letter)) return state;
    return {
      ...state, phase: 'active', round: nextRound, letter: payload.letter,
      startedAt: payload._ts, deadline: payload._ts + STOP_ROUND_MS,
      scores: state.phase === 'result' || state.round === 0 ? {} : state.scores,
      answers: {}, answerVotes: {}, reviewed: {}, result: null,
    };
  }
  if (payload.type === 'soloStopAnswers') {
    if (state.phase !== 'active' || !state.players.length) return state;
    const values = {};
    state.categories.forEach((category) => {
      values[category] = String(payload.values?.[category] || '').trim().slice(0, 80);
    });
    const addr = state.players[0].addr;
    return { ...state, answers: { ...state.answers, [addr]: { values } } };
  }
  if (payload.type === 'soloStopCall') {
    if (state.phase !== 'active' || payload.round !== state.round || !state.players.length) return state;
    const addr = state.players[0].addr;
    const previousValues = state.answers?.[addr]?.values || {};
    const values = {};
    state.categories.forEach((category) => {
      values[category] = String(payload.values?.[category] ?? previousValues[category] ?? '').trim().slice(0, 80);
    });
    if (!state.categories.length || !state.categories.every((category) => String(values[category] || '').trim())) return state;
    return finishStopRound({ ...state, answers: { ...(state.answers || {}), [addr]: { values } } }, 'stop', Number(payload._ts) || 0);
  }
  if (payload.type === 'soloStopTimeout') {
    if (state.phase !== 'active' || payload._ts < state.deadline) return state;
    return finishStopRound(state, 'timeout', Number(payload._ts) || 0);
  }
  return state;
}

const GOLD_PURE_INITIAL_STATE = {
  firstPlaces: {},
  badgePoints: {},
  superGoldCounts: {},
  badgeCycle: '',
  simonRooms: makeRoomStateMap(SIMON_INITIAL_STATE, SIMON_ROOM_IDS),
  stopRooms: makeRoomStateMap(STOP_INITIAL_STATE, STOP_ROOM_IDS),
  pokerRooms: makeRoomStateMap(POKER_INITIAL_STATE, POKER_ROOM_IDS),
  billiardsRooms: makeRoomStateMap(BILLIARDS_INITIAL_STATE, BILLIARDS_ROOM_IDS),
  dominoRooms: makeRoomStateMap(DOMINO_INITIAL_STATE, DOMINO_ROOM_IDS),
  choice: INITIAL_STATE,
  written: WRITTEN_INITIAL_STATE,
  word: WORD_INITIAL_STATE,
  order: ORDER_INITIAL_STATE,
  simon: SIMON_INITIAL_STATE,
  stop: STOP_INITIAL_STATE,
  poker: POKER_INITIAL_STATE,
  billiards: BILLIARDS_INITIAL_STATE,
  radio: RADIO_INITIAL_STATE,
  economy: ECONOMY_INITIAL_STATE,
  shopRestrictions: [],
  appFeedback: { ratings: {}, thumbs: {}, suggestions: [] },
  appRegistrations: {},
  appRegistrationChecks: {},
  appProfiles: {},
  profileByAddr: {},
  trialRegistrations: {},
  appProfileChecks: {},
  profileMessages: [],
  profilePrivateMessages: [],
  profilePvBlocks: {},
  paypalDonationNotices: [],
  donationRewards: {},
  donationPrizeCatalog: [],
  donationKeys: {},
  donationClaims: {},
  radioItemRaffleClaims: {},
  radioStickerUses: {},
  lobbyChatMessages: [],
  sharedAdmins: [],
  primaryAdmin: '',
  adminPinHash: '',
  adminRequests: [],
  adminCredential: null,
  adminLoginAttempts: {},
  adminAuthNonces: [],
  hubAnnouncement: { text: '', by: '', at: 0 },
};

function recordFirstPlace(entries, addr, name) {
  if (!addr) return entries;
  const previous = entries[addr] || { name: 'Jugador', count: 0 };
  return {
    ...entries,
    [addr]: {
      name: String(name || previous.name || 'Jugador').trim().slice(0, 40) || 'Jugador',
      count: (Number(previous.count) || 0) + 1,
    },
  };
}

function migrateProfileEconomy(source, addr, profileId, linkedAddresses = []) {
  if (!profileId) return source || ECONOMY_INITIAL_STATE;
  const economy = source || ECONOMY_INITIAL_STATE;
  const aliases = [...new Set([
    String(addr || ''),
    ...(Array.isArray(linkedAddresses) ? linkedAddresses.map((value) => String(value || '')) : []),
  ])].filter((identity) => identity && identity !== profileId).sort(compareText);
  const wallets = { ...(economy.wallets || {}) };
  const walletSources = aliases.map((identity) => wallets[identity]).filter(Boolean);
  const profileWallet = wallets[profileId];
  let nextEconomy = economy;
  if (walletSources.length) {
    const allWallets = [...walletSources, ...(profileWallet ? [profileWallet] : [])];
    const weeks = [...allWallets.map((wallet) => wallet.week), economy.week].filter(Boolean).sort(compareText);
    const week = weeks[weeks.length - 1] || '';
    const mergedWallet = Object.assign({}, ...walletSources, profileWallet || {});
    wallets[profileId] = {
      ...mergedWallet,
      balance: allWallets.reduce((total, wallet) => total + Math.max(0, Number(wallet.balance) || 0), 0),
      totalEarned: allWallets.reduce((total, wallet) => total + Math.max(0, Number(wallet.totalEarned) || 0), 0),
      weeklyEarned: allWallets.filter((wallet) => wallet.week === week)
        .reduce((total, wallet) => total + Math.max(0, Number(wallet.weeklyEarned) || 0), 0),
      week,
    };
    aliases.forEach((identity) => { delete wallets[identity]; });
    nextEconomy = { ...nextEconomy, wallets };
  }

  const inventories = { ...(nextEconomy.inventories || {}) };
  const inventorySources = aliases.map((identity) => inventories[identity]).filter((items) => items && typeof items === 'object');
  if (inventorySources.length) {
    const mergedInventory = { ...(inventories[profileId] || {}) };
    inventorySources.forEach((items) => Object.entries(items).forEach(([itemId, count]) => {
      mergedInventory[itemId] = (Number(mergedInventory[itemId]) || 0) + Math.max(0, Number(count) || 0);
    }));
    inventories[profileId] = mergedInventory;
    aliases.forEach((identity) => { delete inventories[identity]; });
    nextEconomy = { ...nextEconomy, inventories };
  }

  const equipped = { ...(nextEconomy.equipped || {}) };
  const equippedSources = aliases.map((identity) => equipped[identity]).filter((items) => items && typeof items === 'object');
  if (equippedSources.length) {
    equipped[profileId] = Object.assign({}, ...equippedSources, equipped[profileId] || {});
    aliases.forEach((identity) => { delete equipped[identity]; });
    nextEconomy = { ...nextEconomy, equipped };
  }
  return nextEconomy;
}

// One replayable aggregate for first-place finishes across all shared games.
function shopRestrictionList(state) {
  if (Array.isArray(state?.shopRestrictions)) return state.shopRestrictions;
  return Array.isArray(state?.economy?.shopRestrictions) ? state.economy.shopRestrictions : [];
}

function isShopItemRestricted(state, itemId) {
  return shopRestrictionList(state).includes(String(itemId || ''));
}

function goldPureReducer(state, payload) {
  if (!payload) return state;
  if (payload.type === 'profileDataRestore') {
    const actor = String(payload._from || '');
    const backup = payload.backup;
    if (!payload.verifiedBackupImport || !isSharedAppAdministrator(state, actor) || !validProfileDataBackup(backup)) return state;

    const profiles = mergeBackupTree(state.appProfiles || {}, backup.appProfiles || {});
    const profileByAddr = mergeBackupTree(state.profileByAddr || {}, backup.profileByAddr || {});
    const economyBefore = state.economy || ECONOMY_INITIAL_STATE;
    const importedEconomy = backup.economy || {};
    const restrictions = [...new Set([
      ...shopRestrictionList(state),
      ...(Array.isArray(backup.shopRestrictions) ? backup.shopRestrictions : []),
      ...(Array.isArray(importedEconomy.shopRestrictions) ? importedEconomy.shopRestrictions : []),
    ].map(String))];
    const economy = {
      ...mergeBackupTree(economyBefore, importedEconomy),
      shopRestrictions: restrictions,
    };
    const choiceStats = mergeBackupStats(state.choice, backup.games?.choice);
    const choice = {
      ...choiceStats,
      profileNames: mergeBackupTree(state.choice?.profileNames || {}, backup.choiceProfileNames || {}),
      profileColors: mergeBackupTree(state.choice?.profileColors || {}, backup.profileColors || {}),
      profileLikes: mergeBackupTree(state.choice?.profileLikes || {}, backup.profileLikes || {}),
      profileLikedBy: mergeBackupTree(state.choice?.profileLikedBy || {}, backup.profileLikedBy || {}),
    };
    const simonRooms = mergeBackupRoomMap(state.simonRooms, backup.games?.simonRooms);
    const stopRooms = mergeBackupRoomMap(state.stopRooms, backup.games?.stopRooms);
    const pokerRooms = mergeBackupRoomMap(state.pokerRooms, backup.games?.pokerRooms);
    const billiardsRooms = mergeBackupRoomMap(state.billiardsRooms, backup.games?.billiardsRooms);
    const dominoRooms = mergeBackupRoomMap(state.dominoRooms, backup.games?.dominoRooms);
    const radioBefore = state.radio || RADIO_INITIAL_STATE;
    const radioBackup = backup.games?.radio || {};
    const radio = {
      ...radioBefore,
      quizScores: mergeBackupTree(radioBefore.quizScores || {}, radioBackup.quizScores || {}),
      userPoints: mergeBackupTree(radioBefore.userPoints || {}, radioBackup.userPoints || {}),
      registrations: mergeBackupTree(radioBefore.registrations || {}, radioBackup.registrations || {}),
      identifiers: mergeBackupTree(radioBefore.identifiers || {}, radioBackup.identifiers || {}),
      identifierNames: mergeBackupTree(radioBefore.identifierNames || {}, radioBackup.identifierNames || {}),
      roomColors: mergeBackupTree(radioBefore.roomColors || {}, radioBackup.roomColors || {}),
      djAccessories: mergeBackupTree(radioBefore.djAccessories || [], radioBackup.djAccessories || []),
      djEquipped: mergeBackupTree(radioBefore.djEquipped || {}, radioBackup.djEquipped || {}),
      itemRaffle: mergeBackupTree(radioBefore.itemRaffle || null, radioBackup.itemRaffle || null),
    };
    return {
      ...state,
      appProfiles: profiles,
      profileByAddr,
      appRegistrations: mergeBackupTree(state.appRegistrations || {}, backup.appRegistrations || {}),
      trialRegistrations: mergeBackupTree(state.trialRegistrations || {}, backup.trialRegistrations || {}),
      appFeedback: mergeBackupTree(state.appFeedback || { ratings: {}, thumbs: {}, suggestions: [] }, backup.appFeedback || {}),
      profilePvBlocks: mergeBackupTree(state.profilePvBlocks || {}, backup.profilePvBlocks || {}),
      paypalDonationNotices: mergeBackupTree(state.paypalDonationNotices || [], backup.paypalDonationNotices || []),
      choice,
      written: mergeBackupStats(state.written, backup.games?.written),
      word: mergeBackupStats(state.word, backup.games?.word),
      order: mergeBackupStats(state.order, backup.games?.order),
      simonRooms,
      stopRooms,
      pokerRooms,
      billiardsRooms,
      dominoRooms,
      radio,
      simon: simonRooms?.[SIMON_ROOM_ID] || state.simon,
      stop: stopRooms?.[STOP_ROOM_ID] || state.stop,
      poker: pokerRooms?.[POKER_ROOM_ID] || state.poker,
      billiards: billiardsRooms?.[BILLIARDS_ROOM_ID] || state.billiards,
      economy,
      shopRestrictions: restrictions,
      donationRewards: mergeBackupTree(state.donationRewards || {}, backup.donationRewards || {}),
      donationKeys: mergeBackupTree(state.donationKeys || {}, backup.donationKeys || {}),
      donationClaims: mergeBackupTree(state.donationClaims || {}, backup.donationClaims || {}),
      radioStickerUses: mergeBackupTree(state.radioStickerUses || {}, backup.radioStickerUses || {}),
      radioItemRaffleClaims: mergeBackupTree(state.radioItemRaffleClaims || {}, backup.radioItemRaffleClaims || {}),
      adminCredential: mergeBackupTree(state.adminCredential || null, backup.adminCredential || null),
      adminPinHash: state.adminPinHash || backup.adminPinHash || '',
      adminAuthNonces: mergeBackupTree(state.adminAuthNonces || [], backup.adminAuthNonces || []),
      donationPrizeCatalog: [...new Set([
        ...(state.donationPrizeCatalog || []),
        ...(backup.donationPrizeCatalog || []),
      ])],
      firstPlaces: mergeBackupTree(state.firstPlaces || {}, backup.firstPlaces || {}),
      badgePoints: mergeBackupTree(state.badgePoints || {}, backup.badgePoints || {}),
      superGoldCounts: mergeBackupTree(state.superGoldCounts || {}, backup.superGoldCounts || {}),
      badgeCycle: state.badgeCycle || backup.badgeCycle || '',
    };
  }
  if (payload.type === 'radioDjAccessoryAddOwned') {
    const actor = String(payload._from || '');
    const account = state.profileByAddr?.[actor] || actor;
    const itemId = String(payload.itemId || '');
    const item = SHOP_ITEMS.find((entry) => entry.id === itemId
      && ['nick', 'frame', 'background', 'badge', 'sound'].includes(entry.apply)
      && !entry.hiddenFromShop && !entry.adminOnly && !isRestrictedEffect(entry)
      && (!entry.djOnly || isSharedAppAdministrator(state, actor) || !!state.radio?.djs?.[actor]));
    const radioBefore = state.radio || RADIO_INITIAL_STATE;
    const accessories = Array.isArray(radioBefore.djAccessories) ? radioBefore.djAccessories : [];
    const owned = Number(state.economy?.inventories?.[account]?.[itemId]) || 0;
    if (!actor || !item || owned < 1 || accessories.length >= 30
      || isShopItemRestricted(state, itemId)
      || (state.donationPrizeCatalog || []).includes(itemId)
      || accessories.some((accessory) => accessory.sourceOwnerId === account && accessory.sourceItemId === itemId)) return state;
    const accessory = {
      id: `profile:${account}:${item.id}`,
      label: item.name,
      symbol: item.emoji || '✦',
      kind: item.apply === 'sound' ? 'sound' : 'cosmetic',
      soundId: item.apply === 'sound' ? item.id : '',
      createdBy: actor,
      createdByName: String(state.appProfiles?.[account]?.name || state.choice?.profileNames?.[actor]?.name || 'Jugador').slice(0, 40),
      sourceOwnerId: account,
      sourceItemId: item.id,
      at: Number(payload._ts) || 0,
    };
    return { ...state, radio: { ...radioBefore, djAccessories: [...accessories, accessory] } };
  }
  if (payload.type === 'badgeCycleReset') {
    if (!isValidBadgeCycleReset(state, payload)) return state;
    const cycle = String(payload.cycle || '');
    // The first cycle establishes a baseline. Later monthly resets halve only
    // badge progress and reset every shared game/room scoreboard, not live matches.
    if (!state.badgeCycle) return { ...state, badgeCycle: cycle };
    const badgePoints = Object.fromEntries(Object.entries(state.badgePoints || {}).map(([addr, points]) => [
      addr, Math.floor(Math.max(0, Number(points) || 0) / 2),
    ]));
    const resetPayload = { ...payload, verifiedBadgeCycleReset: true, resetScoreboards: true };
    const simonRooms = resetScoreboardRoomMap(state.simonRooms, resetPayload);
    const stopRooms = resetScoreboardRoomMap(state.stopRooms, resetPayload);
    const pokerRooms = resetScoreboardRoomMap(state.pokerRooms, resetPayload);
    const billiardsRooms = resetScoreboardRoomMap(state.billiardsRooms, resetPayload);
    const dominoRooms = resetScoreboardRoomMap(state.dominoRooms, resetPayload);
    const resetRadio = { ...(state.radio || RADIO_INITIAL_STATE), quizScores: {}, scoreResetCycle: cycle };
    return {
      ...state, badgeCycle: cycle, badgePoints,
      choice: resetScoreboardState(state.choice, resetPayload),
      written: resetScoreboardState(state.written, resetPayload),
      word: resetScoreboardState(state.word, resetPayload),
      order: resetScoreboardState(state.order, resetPayload),
      simonRooms, stopRooms, pokerRooms, billiardsRooms, dominoRooms,
      simon: simonRooms?.[SIMON_ROOM_ID] || state.simon,
      stop: stopRooms?.[STOP_ROOM_ID] || state.stop,
      poker: pokerRooms?.[POKER_ROOM_ID] || state.poker,
      billiards: billiardsRooms?.[BILLIARDS_ROOM_ID] || state.billiards,
      radio: resetRadio,
    };
  }
  if (payload.type === 'radioStickerSend') {
    const sticker = SHOP_ITEMS.find((item) => item.id === payload.stickerId && item.category === 'sticker');
    const account = state.profileByAddr?.[payload._from] || payload._from;
    const purchased = Number(state.economy?.inventories?.[account]?.[sticker?.id]) || 0;
    const bonusUses = Number(state.radioStickerUses?.[account]?.[sticker?.id]) || 0;
    if (!payload._from || !sticker || (purchased < 1 && bonusUses < 1)) return state;
  }
  if (payload.type === 'radioQuestionStart' && payload.prizeType === 'item') {
    const actor = String(payload._from || '');
    const item = SHOP_ITEMS.find((entry) => entry.id === String(payload.prizeItemId || '')
      && entry.category === 'sticker' && !entry.hiddenFromShop && !entry.adminOnly && !entry.djOnly && !isRestrictedEffect(entry));
    if (!isSharedAppAdministrator(state, actor) || !item
      || isShopItemRestricted(state, item.id)
      || (state.donationPrizeCatalog || []).includes(item.id)) return state;
  }
  if (['economyBuy', 'economyEquip'].includes(payload.type)) {
    const item = SHOP_ITEMS.find((entry) => entry.id === payload.itemId);
    const actor = String(payload._from || '');
    if (item?.djOnly && !isSharedAppAdministrator(state, actor) && !state.radio?.djs?.[actor]) return state;
    if (payload.type === 'economyBuy' && item
      && (isShopItemRestricted(state, item.id)
        || (state.donationPrizeCatalog || []).includes(item.id))) return state;
  }
  if (payload.type === 'shopPriceSet') {
    const actor = String(payload._from || '');
    const itemId = String(payload.itemId || '');
    const item = SHOP_ITEMS.find((entry) => entry.id === itemId && !entry.adminOnly);
    const price = Number(payload.price);
    if (!isSharedAppAdministrator(state, actor) || !item || !Number.isSafeInteger(price) || price < 1 || price > 100000) return state;
    const economyBefore = state.economy || ECONOMY_INITIAL_STATE;
    if (Number(economyBefore.shopPrices?.[item.id]) === price) return state;
    return { ...state, economy: { ...economyBefore, shopPrices: { ...(economyBefore.shopPrices || {}), [item.id]: price } } };
  }
  if (payload.type === 'shopRestrictionSet') {
    const actor = String(payload._from || '');
    const itemId = String(payload.itemId || '');
    const item = SHOP_ITEMS.find((entry) => entry.id === itemId && !entry.adminOnly && !entry.hiddenFromShop);
    if (!isSharedAppAdministrator(state, actor) || !item || isRestrictedEffect(item)) return state;
    const economyBefore = state.economy || ECONOMY_INITIAL_STATE;
    const current = shopRestrictionList(state);
    const restricted = payload.restricted === true;
    const next = restricted ? [...new Set([...current, itemId])] : current.filter((id) => id !== itemId);
    const economyRestrictions = Array.isArray(economyBefore.shopRestrictions) ? economyBefore.shopRestrictions : [];
    const sameList = (left, right) => left.length === right.length && left.every((id, index) => id === right[index]);
    if (sameList(next, current) && sameList(next, economyRestrictions)) return state;
    return {
      ...state,
      shopRestrictions: next,
      economy: { ...economyBefore, shopRestrictions: next },
    };
  }
  if (payload.type === 'donationPrizeCatalogSet') {
    const actor = String(payload._from || '');
    const itemId = String(payload.itemId || '');
    const item = PREMIOS_DONANTES.find((entry) => entry.id === itemId);
    if (!isSharedAppAdministrator(state, actor) || !item || item.soloDonantes !== true || item.noEnTienda !== true) return state;
    const current = Array.isArray(state.donationPrizeCatalog) ? state.donationPrizeCatalog : [];
    const next = payload.active === true
      ? [...new Set([...current, itemId])]
      : current.filter((id) => id !== itemId);
    if (next.length === current.length && next.every((id, index) => id === current[index])) return state;
    return { ...state, donationPrizeCatalog: next };
  }
  if (payload.type === 'donationKeyCreate') {
    const actor = String(payload._from || '');
    const key = String(payload.key || '').trim().toUpperCase();
    const catalog = new Set(state.donationPrizeCatalog || []);
    const itemIds = [...new Set((Array.isArray(payload.itemIds) ? payload.itemIds : []).map(String))]
      .filter((id) => catalog.has(id) && PREMIOS_DONANTES.some((item) => item.id === id && item.soloDonantes === true && item.noEnTienda === true))
      .slice(0, 30);
    const targetProfileId = String(payload.targetProfileId || '');
    if (!isSharedAppAdministrator(state, actor) || !/^[A-Z0-9-]{8,24}$/.test(key)
      || state.donationKeys?.[key] || !itemIds.length
      || (targetProfileId && !state.appProfiles?.[targetProfileId])) return state;
    return { ...state, donationKeys: { ...(state.donationKeys || {}), [key]: {
      itemIds, targetProfileId, createdBy: actor, createdAt: Number(payload._ts) || 0, claimedBy: '',
    } } };
  }
  if (payload.type === 'donationKeyRedeem') {
    const actor = String(payload._from || '');
    const key = String(payload.key || '').trim().toUpperCase();
    const account = state.profileByAddr?.[actor] || actor;
    const record = state.donationKeys?.[key];
    if (!actor || !account || !record || record.claimedBy || state.donationClaims?.[account]
      || state.donationRewards?.[account]
      || (record.targetProfileId && record.targetProfileId !== account)) return state;
    return {
      ...state,
      donationKeys: { ...state.donationKeys, [key]: { ...record, claimedBy: account } },
      donationClaims: { ...(state.donationClaims || {}), [account]: {
        status: 'open', key, items: record.itemIds.slice(), openedBy: actor, openedAt: Number(payload._ts) || 0,
      } },
    };
  }
  if (payload.type === 'adminDonationSelfChoose') {
    const actor = String(payload._from || '');
    const item = PREMIOS_DONANTES.find((entry) => entry.id === String(payload.itemId || '')
      && entry.soloDonantes === true && entry.noEnTienda === true);
    if (!isSharedAppAdministrator(state, actor) || !item
      || !(state.donationPrizeCatalog || []).includes(item.id)) return state;
    const account = state.profileByAddr?.[actor] || actor;
    return {
      ...state,
      donationRewards: {
        ...(state.donationRewards || {}),
        [account]: { itemId: item.id, grantedBy: actor, grantedAt: Number(payload._ts) || 0 },
      },
    };
  }
  if (payload.type === 'donationRewardChoose') {
    const actor = String(payload._from || '');
    const account = state.profileByAddr?.[actor] || actor;
    const claim = state.donationClaims?.[account];
    const keyRecord = claim?.key ? state.donationKeys?.[claim.key] : null;
    const item = PREMIOS_DONANTES.find((entry) => entry.id === String(payload.itemId || '')
      && entry.soloDonantes === true && entry.noEnTienda === true);
    if (!actor || !claim || claim.status !== 'open' || !claim.key || claim.openedBy !== actor
      || keyRecord?.claimedBy !== account || !item || !claim.items.includes(item.id)) return state;
    return {
      ...state,
      donationRewards: {
        ...(state.donationRewards || {}),
        [account]: { ...(state.donationRewards?.[account] || {}), itemId: item.id, grantedBy: claim.openedBy || '', grantedAt: Number(payload._ts) || 0 },
      },
      donationClaims: { ...state.donationClaims, [account]: { ...claim, status: 'chosen', itemId: item.id, chosenAt: Number(payload._ts) || 0 } },
    };
  }
  if (payload.type === 'donationRewardClose') {
    const actor = String(payload._from || '');
    const account = state.profileByAddr?.[actor] || actor;
    const claim = state.donationClaims?.[account];
    const keyRecord = claim?.key ? state.donationKeys?.[claim.key] : null;
    if (!actor || !claim || claim.status !== 'open' || !claim.key || claim.openedBy !== actor
      || keyRecord?.claimedBy !== account) return state;
    return { ...state, donationClaims: { ...state.donationClaims, [account]: { ...claim, status: 'closed', closedAt: Number(payload._ts) || 0 } } };
  }
  if (payload.type === 'radioItemRaffleDeliver') {
    const actor = String(payload._from || '');
    const raffleId = String(payload.raffleId || '');
    const targetAddr = String(payload.winnerAddr || '');
    const itemId = String(payload.itemId || '');
    const item = SHOP_ITEMS.find((entry) => entry.id === itemId
      && !entry.hiddenFromShop && !entry.adminOnly && !entry.djOnly && !isRestrictedEffect(entry));
    const raffle = state.radio?.itemRaffle;
    const claims = state.radioItemRaffleClaims || {};
    if (!isSharedAppAdministrator(state, actor) || payload.roomId !== RADIO_ROOM_ID
      || !raffleId || !targetAddr || !item || claims[raffleId]
      || !raffle || raffle.status !== 'drawn' || raffle.raffleId !== raffleId
      || raffle.itemId !== itemId || raffle.winnerAddr !== targetAddr
      || isShopItemRestricted(state, item.id)
      || (state.donationPrizeCatalog || []).includes(item.id)) return state;
    const account = state.profileByAddr?.[targetAddr] || targetAddr;
    const economyBefore = state.economy || ECONOMY_INITIAL_STATE;
    const inventory = { ...(economyBefore.inventories?.[account] || {}) };
    inventory[item.id] = (Number(inventory[item.id]) || 0) + 1;
    const equipped = item.apply
      ? { ...(economyBefore.equipped || {}), [account]: { ...(economyBefore.equipped?.[account] || {}), [item.apply]: item.id } }
      : (economyBefore.equipped || {});
    const radio = radioReducer(state.radio || RADIO_INITIAL_STATE, payload);
    return {
      ...state,
      economy: { ...economyBefore, inventories: { ...(economyBefore.inventories || {}), [account]: inventory }, equipped },
      radio,
      radioItemRaffleClaims: { ...claims, [raffleId]: { itemId: item.id, targetAddr, at: Number(payload._ts) || 0 } },
    };
  }
  if (payload.type === 'radioItemRaffle') {
    const actor = String(payload._from || '');
    const raffleId = String(payload.raffleId || '');
    const targetAddr = String(payload.winnerAddr || '');
    const item = SHOP_ITEMS.find((entry) => entry.id === String(payload.itemId || '')
      && !entry.hiddenFromShop && !entry.adminOnly && !entry.djOnly && !isRestrictedEffect(entry));
    const claims = state.radioItemRaffleClaims || {};
    if (!isSharedAppAdministrator(state, actor) || payload.roomId !== RADIO_ROOM_ID
      || !raffleId || !targetAddr || !item || claims[raffleId]
      || isShopItemRestricted(state, item.id)
      || (state.donationPrizeCatalog || []).includes(item.id)) return state;
    const account = state.profileByAddr?.[targetAddr] || targetAddr;
    const economyBefore = state.economy || ECONOMY_INITIAL_STATE;
    const inventory = { ...(economyBefore.inventories?.[account] || {}) };
    inventory[item.id] = (Number(inventory[item.id]) || 0) + 1;
    const equipped = item.apply
      ? { ...(economyBefore.equipped || {}), [account]: { ...(economyBefore.equipped?.[account] || {}), [item.apply]: item.id } }
      : (economyBefore.equipped || {});
    return {
      ...state,
      economy: { ...economyBefore, inventories: { ...(economyBefore.inventories || {}), [account]: inventory }, equipped },
      radio: radioReducer(state.radio || RADIO_INITIAL_STATE, payload),
      radioItemRaffleClaims: { ...claims, [raffleId]: { itemId: item.id, targetAddr, at: Number(payload._ts) || 0 } },
    };
  }
  if (payload.type === 'economyAdminGrant') {
    const actor = String(payload._from || '');
    const targetAddress = String(payload.target || '');
    const amount = Math.floor(Number(payload.amount));
    if (!isSharedAppAdministrator(state, actor) || !targetAddress
      || !Number.isSafeInteger(amount) || amount < 1 || amount > 100000) return state;
    const target = state.profileByAddr?.[targetAddress] || targetAddress;
    const economyBefore = state.economy || ECONOMY_INITIAL_STATE;
    const economy = addEconomyEarnings(economyBefore, [{ addr: target, amount }], payload._ts);
    return economy === economyBefore ? state : { ...state, economy };
  }
  // Donation acknowledgement is a standalone app reward: it is deliberately
  // not represented by a shop item, wallet entry, or store inventory.
  // The legacy action is recognized only so old room history can be migrated.
  if (payload.type === 'donationRewardGrant' || payload.type === 'economyDonationGrant') {
    const actor = String(payload._from || '');
    const targetAddress = String(payload.target || '');
    const target = state.profileByAddr?.[targetAddress] || targetAddress;
    const legacy = payload.type === 'economyDonationGrant';
    const requestedPrizeId = legacy ? 'arcoiris-vivo' : String(payload.itemId || 'arcoiris-vivo');
    const prize = PREMIOS_DONANTES.find((entry) => entry.id === requestedPrizeId
      && entry.soloDonantes === true && entry.noEnTienda === true);
    if (!isSharedAppAdministrator(state, actor) || !target || targetAddress === actor
      || !prize || (legacy && payload.itemId !== 'nick-arcoiris-vivo')) return state;
    const donationRewards = state.donationRewards || {};
    if (donationRewards[target]) return state;
    return {
      ...state,
      donationRewards: {
        ...donationRewards,
        [target]: { itemId: prize.id, grantedBy: actor, grantedAt: Number(payload._ts) || 0 },
      },
    };
  }
  if (payload.type === '__reset__') return GOLD_PURE_INITIAL_STATE;
  if (payload.type === 'playerProfileCreate' || payload.type === 'playerProfileLogin') {
    const addr = String(payload._from || '');
    const name = String(payload.name || '').trim().replace(/\s+/g, ' ').slice(0, 24);
    const nameKey = normalizeProfileName(name);
    const profileId = accountIdFromName(name);
    const profiles = state.appProfiles || {};
    const existingProfile = findProfileByName(profiles, name);
    const storedProfileId = existingProfile?.profileId || profileId;
    const linkedProfileAddresses = Object.entries(state.profileByAddr || {})
      .filter(([, linkedId]) => linkedId === storedProfileId)
      .map(([linkedAddr]) => linkedAddr);
    const migratedProfileEconomy = migrateProfileEconomy(state.economy, addr, storedProfileId, linkedProfileAddresses);
    const pinHash = String(payload.pinHash || '');
    const requestId = String(payload.requestId || `${addr}:${Number(payload._ts) || 0}`);
    const isOfficialAdminName = normalizeProfileName(name) === normalizeProfileName(OFFICIAL_ADMIN_NICK);
    const profileByAddr = state.profileByAddr || {};
    const checks = state.appProfileChecks || {};
    const finish = (available, reason = '', record = null) => ({
      ...state,
      appProfileChecks: {
        ...checks,
        [addr]: { requestId, available, reason, name: record?.name || name, profileId: record?.profileId || profileId },
      },
    });
    const isLegacyHistoricalEvent = payload.pinDigits == null && payload.pinVersion == null;
    const credentialLength = Number(payload.pinDigits);
    const credentialVersion = Number(payload.pinVersion);
    const supportedCredential = (credentialLength === 8 && credentialVersion === 3)
      || (credentialLength === 6 && credentialVersion === 2)
      || (credentialLength === 4 && credentialVersion === 1);
    if (!addr || name.length < 2 || !nameKey || payload.profileId !== profileId || !/^([a-f0-9]{64})$/i.test(pinHash)
      || (!isLegacyHistoricalEvent && !supportedCredential)) {
      return finish(false, 'Nombre o Clave incorrecto.');
    }
    if (payload.type === 'playerProfileCreate') {
      if (credentialLength !== 8 || credentialVersion !== 3) return finish(false, 'La clave debe tener 8 caracteres, solo letras, números, - o _.');
      const alreadyCreated = profiles[profileId] || existingProfile?.profile;
      const alreadyCreatedId = existingProfile?.profileId || profileId;
      // A room send can succeed while its acknowledgement is delayed. If the
      // same device retries the exact create request, treat that echo as success
      // rather than turning the already-created profile into a false rejection.
      if (alreadyCreated && alreadyCreatedId === profileId
        && String(alreadyCreated.pinHash || '').toLowerCase() === pinHash.toLowerCase()
        && Number(alreadyCreated.pinDigits) === 8 && Number(alreadyCreated.pinVersion) === 3) {
        return {
          ...state,
          profileByAddr: profileByAddr[addr] === profileId ? profileByAddr : { ...profileByAddr, [addr]: profileId },
          economy: migratedProfileEconomy,
          appProfileChecks: { ...checks, [addr]: { requestId, available: true, reason: '', name: alreadyCreated.name || name, profileId } },
        };
      }
      if (profiles[profileId] || existingProfile) return finish(false, 'Ese nombre ya tiene perfil. Usa «Ya tengo perfil» para recuperarlo.');
      const profile = {
        profileId, name, pinHash: pinHash.toLowerCase(),
        pinDigits: 8, pinVersion: 3,
        avatar: '', points: 0, registrationAwarded: false, createdAt: Number(payload._ts) || 0,
      };
      return {
        ...state,
        appProfiles: { ...profiles, [profileId]: profile },
        profileByAddr: { ...profileByAddr, [addr]: profileId },
        economy: migratedProfileEconomy,
        trialRegistrations: {
          ...(state.trialRegistrations || {}),
          [profileId]: { profileId, name, addr, at: Number(payload._ts) || 0 },
        },
        appProfileChecks: { ...checks, [addr]: { requestId, available: true, reason: '', name, profileId } },
      };
    }
    const profile = existingProfile?.profile || null;
    if (!profile) {
      return finish(false, normalizeProfileName(name) === normalizeProfileName(OFFICIAL_ADMIN_NICK)
        ? 'No existe un perfil P@nd@S registrado en esta sala. Por seguridad, ese perfil no puede crearse desde el registro público.'
        : 'No se encontró este perfil en el historial de esta conversación. Los perfiles, puntos y artículos se comparten dentro de la misma sala de Watch2Gether: vuelve a abrir la conversación donde creaste el perfil y verifica el nombre exacto.');
    }
    const needsPinUpgrade = Number(profile.pinDigits) !== 8 || Number(profile.pinVersion) !== 3;
    if (needsPinUpgrade) {
      const newPinHash = String(payload.newPinHash || '');
      if (profile.pinHash !== pinHash.toLowerCase()) return finish(false, 'Nombre o Clave incorrecto.');
      if (isLegacyHistoricalEvent && !newPinHash) {
        return {
          ...state,
          profileByAddr: { ...profileByAddr, [addr]: storedProfileId },
          economy: migratedProfileEconomy,
          appProfileChecks: { ...checks, [addr]: { requestId, available: true, reason: '', name: profile.name, profileId: storedProfileId } },
        };
      }
      if (!/^([a-f0-9]{64})$/i.test(newPinHash) || Number(payload.newPinDigits) !== 8 || Number(payload.newPinVersion) !== 3) {
        return finish(false, 'Este perfil necesita una clave nueva de 8 caracteres.');
      }
      const updatedProfile = {
        ...profile, pinHash: newPinHash.toLowerCase(), pinDigits: 8, pinVersion: 3,
        pinUpdatedAt: Number(payload._ts) || 0,
      };
      return {
        ...state,
        appProfiles: { ...profiles, [profileId]: updatedProfile },
        profileByAddr: { ...profileByAddr, [addr]: storedProfileId },
        economy: migratedProfileEconomy,
        appProfileChecks: { ...checks, [addr]: { requestId, available: true, reason: '', name: profile.name, profileId: storedProfileId } },
      };
    }
    if (profile.pinHash !== pinHash.toLowerCase()) return finish(false, 'Nombre o Clave incorrecto.');
    return {
      ...state,
      profileByAddr: { ...profileByAddr, [addr]: storedProfileId },
      economy: migratedProfileEconomy,
      appProfileChecks: { ...checks, [addr]: { requestId, available: true, reason: '', name: profile.name, profileId: storedProfileId } },
    };
  }
  if (payload.type === 'adminReleaseTrialSeat') {
    const actor = String(payload._from || '');
    const profileId = String(payload.profileId || '');
    const profile = state.appProfiles?.[profileId];
    if (!isSharedAppAdministrator(state, actor) || !profileId || !profile
      || !state.trialRegistrations?.[profileId]) return state;
    const linkedAddresses = Object.entries(state.profileByAddr || {})
      .filter(([, linkedProfileId]) => linkedProfileId === profileId)
      .map(([addr]) => addr);
    if (linkedAddresses.some((addr) => isSharedAppAdministrator(state, addr))) return state;
    const appProfiles = { ...(state.appProfiles || {}) };
    delete appProfiles[profileId];
    const profileByAddr = { ...(state.profileByAddr || {}) };
    const appRegistrations = { ...(state.appRegistrations || {}) };
    const appProfileChecks = { ...(state.appProfileChecks || {}) };
    linkedAddresses.forEach((addr) => {
      delete profileByAddr[addr];
      delete appRegistrations[addr];
      delete appProfileChecks[addr];
    });
    const trialRegistrations = { ...(state.trialRegistrations || {}) };
    delete trialRegistrations[profileId];
    return { ...state, appProfiles, profileByAddr, appRegistrations, appProfileChecks, trialRegistrations };
  }
  if (payload.type === 'adminClearTrial') {
    if (!isSharedAppAdministrator(state, payload._from || '')) return state;
    return {
      ...state,
      appProfiles: {},
      profileByAddr: {},
      appProfileChecks: {},
      appRegistrations: {},
      trialRegistrations: {},
    };
  }
  if (payload.type === 'adminDeletePlayerProfile') {
    const actor = String(payload._from || '');
    const profileId = String(payload.profileId || '');
    const profile = state.appProfiles?.[profileId];
    if (!isSharedAppAdministrator(state, actor) || !profileId || !profile) return state;
    const linkedAddresses = Object.entries(state.profileByAddr || {})
      .filter(([, linkedProfileId]) => linkedProfileId === profileId)
      .map(([addr]) => addr);
    // Never allow profile deletion to remove an administrator's account.
    if (linkedAddresses.some((addr) => isSharedAppAdministrator(state, addr))) return state;
    const appProfiles = { ...(state.appProfiles || {}) };
    const trialRegistrations = { ...(state.trialRegistrations || {}) };
    delete trialRegistrations[profileId];
    delete appProfiles[profileId];
    const profileByAddr = { ...(state.profileByAddr || {}) };
    const appRegistrations = { ...(state.appRegistrations || {}) };
    const linkedKeys = new Set([profileId, ...linkedAddresses]);
    linkedAddresses.forEach((addr) => {
      delete profileByAddr[addr];
      delete appRegistrations[addr];
    });
    const economyBefore = state.economy || ECONOMY_INITIAL_STATE;
    const withoutProfileEntries = (entries) => {
      const next = { ...(entries || {}) };
      linkedKeys.forEach((key) => { delete next[key]; });
      return next;
    };
    const economy = {
      ...economyBefore,
      wallets: withoutProfileEntries(economyBefore.wallets),
      inventories: withoutProfileEntries(economyBefore.inventories),
      equipped: withoutProfileEntries(economyBefore.equipped),
    };
    return { ...state, appProfiles, profileByAddr, appRegistrations, trialRegistrations, economy };
  }
  // Legacy first-user claims, approvals and public hash proofs never grant admin.
  if (payload.type === 'admin_founder_claim' || payload.type === 'admin_request'
    || payload.type === 'admin_approved' || payload.type === 'admin_rejected'
    || payload.type === 'admin_restore' || payload.type === 'admin_key_set') return state;
  if (payload.type === 'adminBootstrap') {
    const actor = String(payload._from || '');
    const profileId = accountIdFromName(OFFICIAL_ADMIN_NICK);
    const name = String(payload.name || '').trim();
    const nonce = String(payload.nonce || '');
    const publicKey = String(payload.publicKey || '');
    const salt = String(payload.salt || '');
    const iv = String(payload.iv || '');
    const encryptedPrivateKey = String(payload.encryptedPrivateKey || '');
    const nonces = Array.isArray(state.adminAuthNonces) ? state.adminAuthNonces : [];
    if (payload.verifiedAdminBootstrap !== true || !actor || payload.profileId !== profileId
      || normalizeProfileName(name) !== normalizeProfileName(OFFICIAL_ADMIN_NICK)
      || !/^([a-f0-9]{64})$/i.test(String(payload.pinHash || ''))
      || Number(payload.pinDigits) !== 8 || Number(payload.pinVersion) !== 3
      || !/^[A-Za-z0-9+/]+=*$/.test(publicKey) || !/^[A-Za-z0-9+/]+=*$/.test(salt)
      || !/^[A-Za-z0-9+/]+=*$/.test(iv) || !/^[A-Za-z0-9+/]+=*$/.test(encryptedPrivateKey)
      || !nonce || nonce.length > 120 || nonces.includes(nonce)
      || state.adminCredential || state.appProfiles?.[profileId]
      || (state.sharedAdmins || []).length > 0 || state.primaryAdmin) return state;
    const previousAccount = String(state.profileByAddr?.[actor] || actor);
    const appProfile = {
      profileId, name: OFFICIAL_ADMIN_NICK, pinHash: String(payload.pinHash).toLowerCase(),
      pinDigits: 8, pinVersion: 3, avatar: '', points: 0, registrationAwarded: false,
      createdAt: Number(payload._ts) || 0,
    };
    const credential = { publicKey, salt, iv, encryptedPrivateKey };
    const adminLoginAttempts = { ...(state.adminLoginAttempts || {}) };
    delete adminLoginAttempts[actor];
    return {
      ...state,
      appProfiles: { ...(state.appProfiles || {}), [profileId]: appProfile },
      profileByAddr: { ...(state.profileByAddr || {}), [actor]: profileId },
      economy: migrateProfileEconomy(state.economy, previousAccount, profileId,
        Object.entries(state.profileByAddr || {}).filter(([, linkedId]) => linkedId === previousAccount).map(([linkedAddr]) => linkedAddr)),
      adminCredential: credential,
      sharedAdmins: [actor],
      primaryAdmin: actor,
      adminLoginAttempts,
      adminAuthNonces: [...nonces, nonce],
      radio: { ...(state.radio || RADIO_INITIAL_STATE), sharedAdmins: [actor], primaryAdmin: actor },
    };
  }
  if (payload.type === 'adminCredentialSet' || payload.type === 'adminCredentialRotate') {
    const actor = String(payload._from || '');
    const profileId = state.profileByAddr?.[actor];
    const credential = {
      publicKey: String(payload.publicKey || ''),
      salt: String(payload.salt || ''),
      iv: String(payload.iv || ''),
      encryptedPrivateKey: String(payload.encryptedPrivateKey || ''),
    };
    const nonce = String(payload.nonce || '');
    const nonces = Array.isArray(state.adminAuthNonces) ? state.adminAuthNonces : [];
    if (!actor || !isOfficialAdminAccount(state, actor)
      || !/^[A-Za-z0-9+/]+=*$/.test(credential.publicKey) || !/^[A-Za-z0-9+/]+=*$/.test(credential.salt)
      || !/^[A-Za-z0-9+/]+=*$/.test(credential.iv) || !/^[A-Za-z0-9+/]+=*$/.test(credential.encryptedPrivateKey)
      || !nonce || nonce.length > 120 || nonces.includes(nonce)) return state;
    if (payload.type === 'adminCredentialSet' && state.adminCredential) return state;
    if (payload.type === 'adminCredentialRotate' && (!state.adminCredential || !isSharedAppAdministrator(state, actor))) return state;
    const adminLoginAttempts = { ...(state.adminLoginAttempts || {}) };
    delete adminLoginAttempts[actor];
    const linkedAddresses = Object.entries(state.profileByAddr || {})
      .filter(([, linkedId]) => linkedId === profileId)
      .map(([linkedAddr]) => linkedAddr);
    const profileByAddr = state.profileByAddr?.[actor] === profileId
      ? state.profileByAddr
      : { ...(state.profileByAddr || {}), [actor]: profileId };
    const economy = migrateProfileEconomy(state.economy, actor, profileId, linkedAddresses);
    return {
      ...state, adminCredential: credential, sharedAdmins: [actor], primaryAdmin: actor,
      profileByAddr, economy, adminLoginAttempts, adminAuthNonces: [...nonces, nonce],
      radio: { ...(state.radio || RADIO_INITIAL_STATE), sharedAdmins: [actor], primaryAdmin: actor },
    };
  }
  if (payload.type === 'adminAccessAttempt') {
    const actor = String(payload._from || '');
    const profileId = state.profileByAddr?.[actor];
    const nonce = String(payload.nonce || '');
    const nonces = Array.isArray(state.adminAuthNonces) ? state.adminAuthNonces : [];
    const attempts = state.adminLoginAttempts || {};
    const lockedUntil = Number(attempts[actor]?.lockedUntil) || 0;
    if (!actor || !isOfficialAdminAccount(state, actor)
      || !state.adminCredential || !nonce || nonce.length > 120 || nonces.includes(nonce)
      || lockedUntil > Number(payload._ts || 0)) return state;
    const adminLoginAttempts = { ...attempts };
    delete adminLoginAttempts[actor];
    const officialProfileId = accountIdFromName(OFFICIAL_ADMIN_NICK);
    const linkedAddresses = Object.entries(state.profileByAddr || {})
      .filter(([, linkedId]) => linkedId === officialProfileId)
      .map(([linkedAddr]) => linkedAddr);
    const profileByAddr = state.profileByAddr?.[actor] === officialProfileId
      ? state.profileByAddr
      : { ...(state.profileByAddr || {}), [actor]: officialProfileId };
    const economy = migrateProfileEconomy(state.economy, actor, officialProfileId, linkedAddresses);
    return {
      ...state, profileByAddr, economy, sharedAdmins: [actor], primaryAdmin: actor, adminLoginAttempts,
      adminAuthNonces: [...nonces, nonce],
      radio: { ...(state.radio || RADIO_INITIAL_STATE), sharedAdmins: [actor], primaryAdmin: actor },
    };
  }
  if (payload.type === 'adminLoginFailed' || payload.type === 'adminRecoveryFailed') {
    const actor = String(payload._from || '');
    const isRecoveryAttempt = payload.type === 'adminRecoveryFailed'
      && payload.profileId === accountIdFromName(OFFICIAL_ADMIN_NICK);
    if (!actor || (!isRecoveryAttempt && !isOfficialAdminAccount(state, actor))) return state;
    const attempts = state.adminLoginAttempts || {};
    const previous = attempts[actor] || { failures: 0, windowStartedAt: 0, lockedUntil: 0 };
    const timestamp = Number(payload._ts) || 0;
    if (Number(previous.lockedUntil) > timestamp) return state;
    const inWindow = Number(previous.windowStartedAt) > 0
      && timestamp - Number(previous.windowStartedAt) < ADMIN_LOCKOUT_MS;
    const failures = inWindow ? (Number(previous.failures) || 0) + 1 : 1;
    return {
      ...state,
      adminLoginAttempts: {
        ...attempts,
        [actor]: {
          failures: Math.min(ADMIN_MAX_ATTEMPTS, failures),
          windowStartedAt: inWindow ? previous.windowStartedAt : timestamp,
          lockedUntil: failures >= ADMIN_MAX_ATTEMPTS ? timestamp + ADMIN_LOCKOUT_MS : 0,
        },
      },
    };
  }
  if (payload.type === 'adminProfileCredentialReset') {
    const addr = String(payload._from || '');
    const profileId = accountIdFromName(OFFICIAL_ADMIN_NICK);
    const hash = String(payload.pinHash || '').toLowerCase();
    const requestId = String(payload.requestId || '');
    if (!payload.verifiedAdminRecovery || !addr || payload.profileId !== profileId
      || !requestId || !/^([a-f0-9]{64})$/.test(hash)
      || Number(payload.pinDigits) !== 8 || Number(payload.pinVersion) !== 3) return state;
    const previous = state.appProfiles?.[profileId] || {
      profileId, name: OFFICIAL_ADMIN_NICK, avatar: '', points: 0, registrationAwarded: false,
    };
    const appProfileChecks = state.appProfileChecks || {};
    const adminLoginAttempts = { ...(state.adminLoginAttempts || {}) };
    delete adminLoginAttempts[addr];
    return {
      ...state,
      appProfiles: { ...(state.appProfiles || {}), [profileId]: {
        ...previous, profileId, name: OFFICIAL_ADMIN_NICK, pinHash: hash,
        pinDigits: 8, pinVersion: 3, pinUpdatedAt: Number(payload._ts) || 0,
      } },
      profileByAddr: { ...(state.profileByAddr || {}), [addr]: profileId },
      economy: migrateProfileEconomy(state.economy, addr, profileId,
        Object.entries(state.profileByAddr || {}).filter(([, linkedId]) => linkedId === profileId).map(([linkedAddr]) => linkedAddr)),
      appProfileChecks: { ...appProfileChecks, [addr]: { requestId, available: true, reason: '', name: OFFICIAL_ADMIN_NICK, profileId } },
      adminLoginAttempts,
      sharedAdmins: [addr],
      primaryAdmin: addr,
      radio: { ...(state.radio || RADIO_INITIAL_STATE), sharedAdmins: [addr], primaryAdmin: addr },
    };
  }
  if (payload.type === 'playerProfileChangeKey') {
    const addr = String(payload._from || '');
    const profileId = String(state.profileByAddr?.[addr] || '');
    const hash = String(payload.pinHash || '').toLowerCase();
    const currentHash = String(payload.currentPinHash || '').toLowerCase();
    const requestId = String(payload.requestId || `${addr}:${Number(payload._ts) || 0}`);
    const profile = state.appProfiles?.[profileId];
    const appProfileChecks = state.appProfileChecks || {};
    const check = (available, reason = '') => ({ ...state, appProfileChecks: { ...appProfileChecks,
      [addr]: { requestId, available, reason, name: profile?.name || '', profileId },
    } });
    if (!addr || !profileId || !profile || !/^([a-f0-9]{64})$/.test(hash)
      || !/^([a-f0-9]{64})$/.test(currentHash)
      || Number(payload.pinDigits) !== 8 || Number(payload.pinVersion) !== 3) return check(false, 'No se pudo validar el cambio de clave.');
    if (profile.pinHash !== currentHash) return check(false, 'La clave actual no coincide.');
    if (profile.pinHash === hash && Number(profile.pinDigits) === 8 && Number(profile.pinVersion) === 3) return check(true);
    return {
      ...state,
      appProfiles: { ...state.appProfiles, [profileId]: {
        ...profile, pinHash: hash, pinDigits: 8, pinVersion: 3, pinUpdatedAt: Number(payload._ts) || 0,
      } },
      appProfileChecks: { ...appProfileChecks, [addr]: { requestId, available: true, reason: '', name: profile.name || '', profileId } },
    };
  }
  if (payload.type === 'admin_request') {
    const addr = String(payload._from || '');
    if (!addr || payload.addr !== addr || !state.adminPinHash
      || String(payload.adminKeyProof || '') !== state.adminPinHash
      || isSharedAppAdministrator(state, addr)
      || (state.adminRequests || []).some((request) => request.addr === addr)) return state;
    const requestId = String(payload.requestId || `${addr}:${Number(payload._ts) || 0}`);
    const adminRequests = [...(state.adminRequests || []), {
      id: requestId, addr,
      name: String(payload.name || 'Jugador').trim().slice(0, 40) || 'Jugador',
      at: Number(payload._ts) || 0,
    }].slice(-50);
    return { ...state, adminRequests };
  }
  if (payload.type === 'admin_approved' || payload.type === 'admin_rejected') {
    const approver = String(payload._from || '');
    const target = String(payload.addr || '');
    if (!isSharedAppAdministrator(state, approver) || !target || target === approver
      || !(state.adminRequests || []).some((request) => request.addr === target)) return state;
    const adminRequests = (state.adminRequests || []).filter((request) => request.addr !== target);
    const radio = radioReducer(state.radio || RADIO_INITIAL_STATE, payload);
    if (payload.type === 'admin_rejected') return { ...state, adminRequests, radio };
    // Admin access is a single active-device seat. Approving a new device
    // transfers the role instead of accumulating permanently privileged devices.
    const sharedAdmins = [target];
    return { ...state, sharedAdmins, primaryAdmin: target, adminRequests, radio };
  }
  if (payload.type === 'admin_logout') {
    const addr = String(payload._from || '');
    if (!isSharedAppAdministrator(state, addr)) return state;
    return {
      ...state,
      sharedAdmins: [],
      primaryAdmin: addr,
      radio: { ...(state.radio || RADIO_INITIAL_STATE), sharedAdmins: [], primaryAdmin: addr },
    };
  }
  if (payload.type === 'hubAnnouncement') {
    if (!isSharedAppAdministrator(state, payload._from || '')) return state;
    const text = String(payload.text || '').trim().slice(0, 280);
    // An empty announcement must not erase the last shared phrase; an admin
    // replaces it by publishing a new non-empty message.
    if (!text) return state;
    const current = state.hubAnnouncement || { text: '', by: '', at: 0 };
    if (current.text === text && current.by === payload._from) return state;
    return { ...state, hubAnnouncement: { text, by: payload._from, at: Number(payload._ts) || 0 } };
  }
  if (payload.type === 'lobbyChat') {
    const addr = String(payload._from || '');
    const text = String(payload.text || '').trim().slice(0, 280);
    const stickerId = String(payload.stickerId || '');
    if (!addr || (!text && !stickerId)) return state;
    const messages = Array.isArray(state.lobbyChatMessages) ? state.lobbyChatMessages : [];
    const id = `${addr}:${Number(payload._ts) || 0}`;
    if (messages.some((message) => message.id === id)) return state;
    let economy = state.economy || ECONOMY_INITIAL_STATE;
    if (stickerId) {
      const sticker = SHOP_ITEMS.find((item) => item.id === stickerId && item.category === 'sticker');
      const account = state.profileByAddr?.[addr] || addr;
      if (!sticker || (Number(economy.inventories?.[account]?.[stickerId]) || 0) < 1) return state;
      economy = economyReducer(economy, { ...payload, type: 'economyUseSticker', itemId: stickerId, _from: account });
    }
    const accountForSound = state.profileByAddr?.[addr] || addr;
    const equippedSound = economy.equipped?.[accountForSound]?.sound || '';
    const requestedSound = SHOP_ITEMS.find((item) => item.id === String(payload.soundId || '') && item.category === 'sound');
    const soundId = requestedSound && requestedSound.id === equippedSound && (!requestedSound.djOnly
      || isSharedAppAdministrator(state, addr) || !!state.radio?.djs?.[addr]) ? requestedSound.id : '';
    return {
      ...state,
      economy,
      lobbyChatMessages: [...messages, {
        id, addr,
        name: String(payload.name || 'Jugador').trim().slice(0, 40) || 'Jugador',
        text, stickerId, soundId, at: Number(payload._ts) || 0,
      }].slice(-120),
    };
  }
  if (payload.type === 'appRegister') {
    const addr = String(payload._from || '');
    const name = String(payload.name || '').trim().replace(/\s+/g, ' ').slice(0, 24);
    if (!addr) return state;
    const registrations = state.appRegistrations || {};
    const registrationChecks = state.appRegistrationChecks || {};
    const requestId = String(payload.requestId || `${addr}:${Number(payload._ts) || 0}`);
    const check = (available, reason = '') => ({
      ...state,
      appRegistrationChecks: {
        ...registrationChecks,
        [addr]: { requestId, available, reason, name },
      },
    });
    if (registrations[addr]) return check(true);
    if (name.length < 2) return check(false, 'El nombre debe tener al menos 2 caracteres.');
    const profileId = state.profileByAddr?.[addr] || '';
    const accountProfile = profileId ? state.appProfiles?.[profileId] : null;
    if (accountProfile?.registrationAwarded) {
      return {
        ...state,
        appRegistrations: { ...registrations, [addr]: { id: radioUserId(addr), name, profileId, invitedBy: '', at: Number(payload._ts) || 0 } },
        appRegistrationChecks: { ...registrationChecks, [addr]: { requestId, available: true, reason: '', name } },
      };
    }

    const profileNames = state.choice?.profileNames || {};
    const normalizedName = normalizeProfileName(name);
    const isTaken = Object.entries(registrations).some(([otherAddr, registration]) => {
      if (otherAddr === addr || (profileId && (state.profileByAddr?.[otherAddr] === profileId || registration?.profileId === profileId))) return false;
      const currentName = profileNames[otherAddr]?.name || registration?.name || '';
      return normalizeProfileName(currentName) === normalizedName;
    }) || Object.entries(profileNames).some(([otherAddr, profile]) => (
      otherAddr !== addr && !(profileId && state.profileByAddr?.[otherAddr] === profileId)
        && normalizeProfileName(profile?.name) === normalizedName
    ));
    if (isTaken) return check(false, 'Ese nombre ya está en uso. Elige otro.');

    const inviteCode = String(payload.inviterId || '').trim().toUpperCase().slice(0, 40);
    const inviteName = normalizeProfileName(payload.inviterName || '');
    const inviter = inviteCode
      ? Object.keys(registrations).find((registeredAddr) => registeredAddr !== addr
        && radioUserId(registeredAddr) === inviteCode)
      : inviteName
        ? Object.keys(registrations).find((registeredAddr) => registeredAddr !== addr
          && normalizeProfileName(profileNames[registeredAddr]?.name || registrations[registeredAddr]?.name || '') === inviteName)
        : '';
    const accountAddr = profileId || addr;
    const inviterAccount = inviter ? state.profileByAddr?.[inviter] || inviter : '';
    const economy = addEconomyEarnings(state.economy || ECONOMY_INITIAL_STATE, [
      { addr: accountAddr, amount: 100 },
      ...(inviterAccount ? [{ addr: inviterAccount, amount: 150 }] : []),
    ], payload._ts);
    return {
      ...state,
      appRegistrations: {
        ...registrations,
        [addr]: { id: radioUserId(addr), name, profileId: profileId || '', invitedBy: inviter || '', at: Number(payload._ts) || 0 },
      },
      ...(profileId ? { appProfiles: { ...(state.appProfiles || {}), [profileId]: { ...accountProfile, registrationAwarded: true } } } : {}),
      appRegistrationChecks: {
        ...registrationChecks,
        [addr]: { requestId, available: true, reason: '', name },
      },
      economy,
    };
  }
  if (payload.type === 'adminProfileMessage') {
    const senderIsAppAdmin = isSharedAppAdministrator(state, payload._from || '');
    const target = String(payload.target || '');
    const text = String(payload.text || '').trim().slice(0, 240);
    if (!senderIsAppAdmin || !target || target === payload._from || !text) return state;
    const messages = Array.isArray(state.profileMessages) ? state.profileMessages : [];
    const id = `${payload._from}:${Number(payload._ts) || 0}:${target}`;
    if (messages.some((message) => message.id === id)) return state;
    return {
      ...state,
      profileMessages: [...messages, {
        id,
        from: payload._from,
        target,
        name: String(payload.name || 'Administradora').trim().slice(0, 40) || 'Administradora',
        text,
        at: Number(payload._ts) || 0,
      }].slice(-200),
    };
  }
  if (payload.type === 'profilePvBlock') {
    const owner = String(payload._from || '');
    const blockedAddr = String(payload.blockedAddr || '');
    if (!owner || !blockedAddr || owner === blockedAddr
      || isSharedAppAdministrator(state, blockedAddr)) return state;
    const currentBlocks = state.profilePvBlocks || {};
    const current = Array.isArray(currentBlocks[owner]) ? currentBlocks[owner] : [];
    const next = payload.blocked === true
      ? (current.includes(blockedAddr) ? current : [...current, blockedAddr])
      : current.filter((addr) => addr !== blockedAddr);
    if (next === current || (payload.blocked !== true && next.length === current.length)) return state;
    return { ...state, profilePvBlocks: { ...currentBlocks, [owner]: next } };
  }
  if (payload.type === 'profilePrivateMessage') {
    const from = String(payload._from || '');
    const target = String(payload.target || '');
    const text = String(payload.text || '').trim().slice(0, 500);
    if (!from || !target || from === target || !text
      || isSharedAppAdministrator(state, from)
      || (state.profilePvBlocks?.[target] || []).includes(from)) return state;
    const messages = Array.isArray(state.profilePrivateMessages) ? state.profilePrivateMessages : [];
    const id = `${from}:${Number(payload._ts) || 0}:${target}`;
    if (messages.some((message) => message.id === id)) return state;
    return {
      ...state,
      profilePrivateMessages: [...messages, {
        id, from, target,
        fromName: String(payload.name || 'Jugador').trim().slice(0, 40) || 'Jugador',
        text,
        at: Number(payload._ts) || 0,
      }].slice(-300),
    };
  }
  if (payload.type === 'paypalDonationNotice') {
    if (!payload._from) return state;
    const notices = Array.isArray(state.paypalDonationNotices) ? state.paypalDonationNotices : [];
    const id = `${payload._from}:${Number(payload._ts) || 0}`;
    if (notices.some((notice) => notice.id === id)) return state;
    return {
      ...state,
      paypalDonationNotices: [...notices, {
        id,
        addr: payload._from,
        name: String(payload.name || 'Jugador').trim().slice(0, 40) || 'Jugador',
        at: Number(payload._ts) || 0,
      }].slice(-100),
    };
  }
  if (payload.type === 'appRating') {
    const rating = Number(payload.rating);
    if (!payload._from || !Number.isInteger(rating) || rating < 1 || rating > 3) return state;
    const feedback = state.appFeedback || { ratings: {}, thumbs: {}, suggestions: [] };
    const existingThumbs = feedback.thumbs || {};
    const { [payload._from]: _removedThumb, ...thumbs } = existingThumbs;
    if (Number(feedback.ratings?.[payload._from]) === rating && !existingThumbs[payload._from]) return state;
    return {
      ...state,
      appFeedback: {
        ...feedback,
        ratings: { ...(feedback.ratings || {}), [payload._from]: rating },
        thumbs,
      },
    };
  }
  if (payload.type === 'appThumb') {
    if (!payload._from) return state;
    const feedback = state.appFeedback || { ratings: {}, thumbs: {}, suggestions: [] };
    const thumbs = feedback.thumbs || {};
    if (payload.active === true) {
      if (feedback.ratings?.[payload._from] || thumbs[payload._from]) return state;
      return {
        ...state,
        appFeedback: {
          ...feedback,
          thumbs: {
            ...thumbs,
            [payload._from]: {
              name: String(payload.name || 'Jugador').trim().slice(0, 40) || 'Jugador',
              at: Number(payload._ts) || 0,
            },
          },
        },
      };
    }
    if (!thumbs[payload._from]) return state;
    const { [payload._from]: _removedThumb, ...remainingThumbs } = thumbs;
    return { ...state, appFeedback: { ...feedback, thumbs: remainingThumbs } };
  }
  if (payload.type === 'appSuggestion') {
    const text = String(payload.text || '').trim().slice(0, 240);
    if (!payload._from || !text) return state;
    const feedback = state.appFeedback || { ratings: {}, thumbs: {}, suggestions: [] };
    const id = `${payload._from}:${Number(payload._ts) || 0}`;
    if ((feedback.suggestions || []).some((suggestion) => suggestion.id === id)) return state;
    const suggestion = {
      id,
      addr: payload._from,
      name: String(payload.name || 'Jugador').trim().slice(0, 40) || 'Jugador',
      text,
      at: Number(payload._ts) || 0,
    };
    return { ...state, appFeedback: { ...feedback, suggestions: [...(feedback.suggestions || []), suggestion].slice(-50) } };
  }

  const economyBefore = state.economy || ECONOMY_INITIAL_STATE;
  const economySender = state.profileByAddr?.[payload._from] || payload._from;
  const economyTarget = state.profileByAddr?.[payload.target] || payload.target;
  const economyPayload = economySender || economyTarget
    ? { ...payload, _from: economySender, target: economyTarget }
    : payload;
  const linkedProfileId = state.profileByAddr?.[String(payload._from || '')] || '';
  // Never accept a client-supplied profileId as identity. It must match the
  // profile already linked to the stamped WebXDC sender in the shared log.
  const gamePayload = { ...payload, profileId: linkedProfileId };
  let economy = economyReducer(economyBefore, economyPayload);
  const choice = gameReducer(state.choice, gamePayload);
  const written = writtenReducer(state.written, gamePayload);
  const word = wordReducer(state.word, gamePayload);
  const order = orderReducer(state.order, gamePayload);

  const simonRoomId = SIMON_ROOM_IDS.includes(payload.roomId) ? payload.roomId : SIMON_ROOM_ID;
  const stopRoomId = STOP_ROOM_IDS.includes(payload.roomId) ? payload.roomId : STOP_ROOM_ID;
  const pokerRoomId = POKER_ROOM_IDS.includes(payload.roomId) ? payload.roomId : POKER_ROOM_ID;
  const billiardsRoomId = BILLIARDS_ROOM_IDS.includes(payload.roomId) ? payload.roomId : BILLIARDS_ROOM_ID;
  const dominoRoomId = DOMINO_ROOM_IDS.includes(payload.roomId) ? payload.roomId : DOMINO_ROOM_ID;
  const simonBefore = state.simonRooms?.[simonRoomId] || { ...SIMON_INITIAL_STATE, roomId: simonRoomId };
  const stopBefore = state.stopRooms?.[stopRoomId] || { ...STOP_INITIAL_STATE, roomId: stopRoomId };
  const pokerBefore = state.pokerRooms?.[pokerRoomId] || { ...POKER_INITIAL_STATE, roomId: pokerRoomId };
  const billiardsBefore = state.billiardsRooms?.[billiardsRoomId] || { ...BILLIARDS_INITIAL_STATE, roomId: billiardsRoomId };
  const dominoBefore = state.dominoRooms?.[dominoRoomId] || { ...DOMINO_INITIAL_STATE, roomId: dominoRoomId };
  const simon = simonReducer(simonBefore, { ...gamePayload, roomId: simonRoomId });
  const stop = stopReducer(stopBefore, { ...gamePayload, roomId: stopRoomId });
  const poker = pokerReducer(pokerBefore, { ...gamePayload, roomId: pokerRoomId });
  const billiards = billiardsReducer(billiardsBefore, { ...gamePayload, roomId: billiardsRoomId });
  const domino = dominoReducer(dominoBefore, { ...gamePayload, roomId: dominoRoomId });
  let simonRooms = simon === simonBefore ? state.simonRooms : { ...(state.simonRooms || {}), [simonRoomId]: simon };
  if (payload.type === 'weeklyReset') {
    SIMON_ROOM_IDS.forEach((roomId) => {
      const before = simonRooms?.[roomId] || { ...SIMON_INITIAL_STATE, roomId };
      const after = simonReducer(before, { ...payload, roomId });
      if (after !== before) simonRooms = { ...(simonRooms || {}), [roomId]: after };
    });
  }
  const stopRooms = stop === stopBefore ? state.stopRooms : { ...(state.stopRooms || {}), [stopRoomId]: stop };
  const pokerRooms = poker === pokerBefore ? state.pokerRooms : { ...(state.pokerRooms || {}), [pokerRoomId]: poker };
  const billiardsRooms = billiards === billiardsBefore ? state.billiardsRooms : { ...(state.billiardsRooms || {}), [billiardsRoomId]: billiards };
  const dominoRooms = domino === dominoBefore ? state.dominoRooms : { ...(state.dominoRooms || {}), [dominoRoomId]: domino };
  const simonCompat = simonRoomId === SIMON_ROOM_ID ? simon : state.simon;
  const stopCompat = stopRoomId === STOP_ROOM_ID ? stop : state.stop;
  const pokerCompat = pokerRoomId === POKER_ROOM_ID ? poker : state.poker;
  const billiardsCompat = billiardsRoomId === BILLIARDS_ROOM_ID ? billiards : state.billiards;
  const radioBefore = state.radio || RADIO_INITIAL_STATE;
  const radio = radioReducer(radioBefore, gamePayload);
  let radioItemRaffleClaims = state.radioItemRaffleClaims;
  let radioStickerUses = state.radioStickerUses || {};
  if (payload.type === 'radioStickerSend') {
    const sticker = SHOP_ITEMS.find((item) => item.id === payload.stickerId && item.category === 'sticker');
    const account = state.profileByAddr?.[payload._from] || payload._from;
    const currentUses = Number(radioStickerUses?.[account]?.[sticker?.id]) || 0;
    if (sticker && currentUses > 0) {
      const nextAccountUses = { ...(radioStickerUses[account] || {}) };
      if (currentUses <= 1) delete nextAccountUses[sticker.id];
      else nextAccountUses[sticker.id] = currentUses - 1;
      const nextUses = { ...radioStickerUses };
      if (Object.keys(nextAccountUses).length) nextUses[account] = nextAccountUses;
      else delete nextUses[account];
      radioStickerUses = nextUses;
    }
  }
  const priorQuiz = radioBefore.quizQuestion;
  const wonItemQuiz = payload.type === 'radioQuizAnswer'
    && priorQuiz?.active === true
    && priorQuiz.id === payload.questionId
    && priorQuiz.prizeType === 'item'
    && !priorQuiz.winner
    && radio.quizQuestion?.id === priorQuiz.id
    && radio.quizQuestion?.winner?.addr === payload._from
    && radio.quizQuestion?.prizeType === 'item'
    ? radio.itemRaffle
    : null;
  const prizeItem = wonItemQuiz?.source === 'quiz'
    ? SHOP_ITEMS.find((item) => item.id === priorQuiz.prizeItemId
      && !item.hiddenFromShop && !item.adminOnly && !item.djOnly && !isRestrictedEffect(item))
    : null;
  const raffleClaimsBefore = state.radioItemRaffleClaims || {};
  if (wonItemQuiz?.status === 'drawn' && wonItemQuiz.winnerAddr === payload._from
    && wonItemQuiz.raffleId && prizeItem && !raffleClaimsBefore[wonItemQuiz.raffleId]
    && !(state.economy?.shopRestrictions || []).includes(prizeItem.id)
    && !(state.donationPrizeCatalog || []).includes(prizeItem.id)) {
    const targetAddr = wonItemQuiz.winnerAddr;
    const account = state.profileByAddr?.[targetAddr] || targetAddr;
    if (prizeItem.category === 'sticker') {
      const accountUses = { ...(radioStickerUses[account] || {}) };
      accountUses[prizeItem.id] = (Number(accountUses[prizeItem.id]) || 0) + 1;
      radioStickerUses = { ...radioStickerUses, [account]: accountUses };
    } else {
      const inventory = { ...(economy.inventories?.[account] || {}) };
      inventory[prizeItem.id] = (Number(inventory[prizeItem.id]) || 0) + 1;
      const equipped = prizeItem.apply
        ? { ...(economy.equipped || {}), [account]: { ...(economy.equipped?.[account] || {}), [prizeItem.apply]: prizeItem.id } }
        : (economy.equipped || {});
      economy = {
        ...economy,
        inventories: { ...(economy.inventories || {}), [account]: inventory },
        equipped,
      };
    }
    radioItemRaffleClaims = {
      ...raffleClaimsBefore,
      [wonItemQuiz.raffleId]: { itemId: prizeItem.id, targetAddr, at: Number(payload._ts) || 0 },
    };
  }
  let firstPlaces = state.firstPlaces;

  if (state.choice.phase === 'active' && choice.phase === 'resolved' && choice.winner?.addr) {
    firstPlaces = recordFirstPlace(firstPlaces, choice.winner.addr, choice.winner.name);
  }
  if (state.written.phase === 'active' && written.phase === 'resolved' && written.winner?.addr) {
    firstPlaces = recordFirstPlace(firstPlaces, written.winner.addr, written.winner.name);
  }
  if (state.word.phase === 'active' && word.phase === 'resolved' && word.winner?.addr) {
    firstPlaces = recordFirstPlace(firstPlaces, word.winner.addr, word.winner.name);
  }
  if (state.order.phase === 'active' && order.phase === 'resolved' && order.winner?.addr) {
    firstPlaces = recordFirstPlace(firstPlaces, order.winner.addr, order.winner.name);
  }
  if (simonBefore.phase !== 'complete' && simon.phase === 'complete' && simon.champion) {
    const champion = simon.players.find((player) => player.addr === simon.champion);
    firstPlaces = recordFirstPlace(firstPlaces, simon.champion, champion?.name);
  }
  if (stopBefore.phase !== 'result' && stop.phase === 'result') {
    const results = stop.result?.players || [];
    if (stop.result?.reason === 'abandon' && Array.isArray(stop.result.winners)) {
      stop.result.winners.forEach((player) => {
        firstPlaces = recordFirstPlace(firstPlaces, player.addr, player.name);
      });
    } else {
      const bestScore = Math.max(0, ...results.map((player) => Number(player.points) || 0));
      if (bestScore > 0) {
        results.filter((player) => (Number(player.points) || 0) === bestScore).forEach((player) => {
          firstPlaces = recordFirstPlace(firstPlaces, player.addr, player.name);
        });
      }
    }
  }
  if (pokerBefore.champion !== poker.champion && poker.champion) {
    firstPlaces = recordFirstPlace(firstPlaces, poker.champion, poker.lastHand?.championName);
  }
  if (billiardsBefore.phase !== 'complete' && billiards.phase === 'complete' && billiards.winner?.addr) {
    firstPlaces = recordFirstPlace(firstPlaces, billiards.winner.addr, billiards.winner.name);
  }
  if (dominoBefore.phase !== 'complete' && domino.phase === 'complete') {
    (domino.matchWinner?.players || []).forEach((player) => {
      firstPlaces = recordFirstPlace(firstPlaces, player.addr, player.name);
    });
  }

  const earnings = [];
  const badgeEarnings = [];
  const collectScoreIncrease = (before, after, countForBadges = true) => {
    Object.entries(after || {}).forEach(([addr, score]) => {
      const nextPoints = typeof score === 'number' ? score : Number(score?.points) || 0;
      const priorScore = before?.[addr];
      const priorPoints = typeof priorScore === 'number' ? priorScore : Number(priorScore?.points) || 0;
      const delta = nextPoints - priorPoints;
      if (delta > 0) {
        const entry = { addr, amount: delta };
        earnings.push(entry);
        if (countForBadges) badgeEarnings.push(entry);
      }
    });
  };
  const collectRoomScoreIncrease = (beforeRooms, afterRooms) => {
    Object.entries(afterRooms || {}).forEach(([roomId, roomState]) => {
      collectScoreIncrease(beforeRooms?.[roomId]?.scores, roomState?.scores);
    });
  };
  collectScoreIncrease(state.choice?.scores, choice.scores);
  collectScoreIncrease(state.written?.scores, written.scores);
  collectScoreIncrease(state.word?.scores, word.scores);
  collectScoreIncrease(state.order?.scores, order.scores);
  collectScoreIncrease(state.radio?.quizScores, radio.quizScores);
  collectScoreIncrease(state.radio?.userPoints, radio.userPoints, false);
  collectRoomScoreIncrease(state.stopRooms, stopRooms);
  collectRoomScoreIncrease(state.simonRooms, simonRooms);
  collectRoomScoreIncrease(state.billiardsRooms, billiardsRooms);
  collectRoomScoreIncrease(state.dominoRooms, dominoRooms);
  collectRoomScoreIncrease(state.pokerRooms, pokerRooms);
  if (earnings.length) economy = addEconomyEarnings(economy, earnings.map((entry) => ({
    ...entry,
    addr: state.profileByAddr?.[entry.addr] || entry.addr,
  })), payload._ts);
  const badgeProgress = updateBadgeProgress(state, badgeEarnings.map((entry) => ({
    ...entry,
    addr: state.profileByAddr?.[entry.addr] || entry.addr,
  })), payload._ts);

  if (firstPlaces === state.firstPlaces && choice === state.choice && written === state.written
    && word === state.word && order === state.order && simonRooms === state.simonRooms && stopRooms === state.stopRooms
    && pokerRooms === state.pokerRooms && billiardsRooms === state.billiardsRooms && dominoRooms === state.dominoRooms && radio === state.radio
    && economy === economyBefore && radioItemRaffleClaims === state.radioItemRaffleClaims
    && radioStickerUses === state.radioStickerUses
    && badgeProgress.badgePoints === state.badgePoints
    && badgeProgress.superGoldCounts === state.superGoldCounts) return state;
  return { ...state, firstPlaces, choice, written, word, order,
    badgePoints: badgeProgress.badgePoints, superGoldCounts: badgeProgress.superGoldCounts,
    simon: simonCompat, stop: stopCompat,
    poker: pokerCompat, billiards: billiardsCompat, simonRooms, stopRooms, pokerRooms, billiardsRooms, dominoRooms, radio, economy,
    ...(radioItemRaffleClaims !== state.radioItemRaffleClaims ? { radioItemRaffleClaims } : {}),
    ...(radioStickerUses !== state.radioStickerUses ? { radioStickerUses } : {}) };
}

const SIMON_ROOMS_REDUCER = createRoomStateReducer(simonReducer, SIMON_INITIAL_STATE, SIMON_ROOM_IDS, SIMON_ROOM_ID, 'simonRooms');
const STOP_ROOMS_REDUCER = createRoomStateReducer(stopReducer, STOP_INITIAL_STATE, STOP_ROOM_IDS, STOP_ROOM_ID, 'stopRooms');
const POKER_ROOMS_REDUCER = createRoomStateReducer(pokerReducer, POKER_INITIAL_STATE, POKER_ROOM_IDS, POKER_ROOM_ID, 'pokerRooms');

function stripSoloRewards(state) {
  // Keep device-local points, but never grant shared-profile medals in practice.
  return { ...state, badges: {}, badgeCounts: {} };
}

function soloSkipRound(state, payload) {
  if (!payload || payload.type !== 'soloSkip') return null;
  if (!Number.isInteger(payload.questionId) || payload.questionId < 0) return state;
  return {
    ...state,
    ...(payload.trackWrittenConcept === true ? { recentConceptIds: recentWrittenConcepts(state, payload.questionId) } : {}),
    round: (Number(state.round) || 0) + 1,
    phase: 'active',
    questionId: payload.questionId,
    startedAt: payload._ts,
    deadline: payload._ts + ROUND_MS,
    startedBy: payload._from || 'solo',
    winner: null,
    lastGuess: null,
    guesses: [],
  };
}

function soloChoiceReducer(state, payload) {
  const skipped = soloSkipRound(state, payload);
  return stripSoloRewards(skipped === null ? gameReducer(state, payload) : skipped);
}

function soloWrittenReducer(state, payload) {
  const skipped = soloSkipRound(state, payload);
  return stripSoloRewards(skipped === null ? writtenReducer(state, payload) : skipped);
}

function soloWordReducer(state, payload) {
  const skipped = soloSkipRound(state, payload);
  return stripSoloRewards(skipped === null ? wordReducer(state, payload) : skipped);
}

function soloOrderReducer(state, payload) {
  const skipped = soloSkipRound(state, payload);
  return stripSoloRewards(skipped === null ? orderReducer(state, payload) : skipped);
}

function soloPayload(payload) {
  return { ...payload, _ts: Date.now(), _from: session.selfAddr || 'solo' };
}

function randomizeAudioStart(audio) {
  if (!audio) return;
  const seek = () => {
    const duration = Number(audio.duration);
    if (!Number.isFinite(duration) || duration < 2) return;

    // Keep roughly a minute of audio available after the chosen start when
    // possible, and never loop forever when a track is short.
    const endMargin = duration > 75 ? 65 : Math.max(0, Math.floor(duration * 0.2));
    const maxStart = Math.max(0, Math.floor(duration - endMargin));
    const previous = Number.isFinite(audio._randomStartTime) ? audio._randomStartTime : -1;
    const current = Math.floor(Number(audio.currentTime) || 0);
    let candidates = Array.from({ length: maxStart + 1 }, (_, second) => second)
      .filter((second) => (previous < 0 || Math.abs(second - previous) >= 30)
        && Math.abs(second - current) >= 30);

    // Short files may not have a position 30 seconds away; still avoid the
    // exact previous start whenever another position is available.
    if (!candidates.length) {
      candidates = Array.from({ length: maxStart + 1 }, (_, second) => second)
        .filter((second) => previous < 0 || second !== previous);
    }
    if (!candidates.length) candidates = [0];

    const target = candidates[Math.floor(Math.random() * candidates.length)];
    try {
      audio.currentTime = target;
      audio._randomStartTime = target;
    } catch { /* Retry on the next start if seeking is unavailable. */ }
  };
  if (audio.readyState >= 1 && Number.isFinite(audio.duration)) seek();
  else audio.addEventListener('loadedmetadata', seek, { once: true });
}

function formatTime(milliseconds) {
  if (milliseconds < 0) return '--:--';
  const seconds = Math.ceil(milliseconds / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function formatResponseTime(milliseconds) {
  return `${(Math.max(0, milliseconds) / 1000).toFixed(1).replace('.', ',')} s`;
}

function WordIllustration({ symbol, index }) {
  const fills = ['#2f4776', '#3c315f', '#2c5a5b'];
  const accents = ['#83c7ff', '#d7a4ff', '#8ce4c4'];
  return html`<svg class="word-picture" viewBox="0 0 140 96" role="img" aria-label=${`Ilustración de pista ${index + 1}`}>
    <rect x="1" y="1" width="138" height="94" rx="14" fill=${fills[index % fills.length]} />
    <circle cx="112" cy="22" r="23" fill=${accents[index % accents.length]} opacity=".18" />
    <circle cx="24" cy="78" r="18" fill="#ffffff" opacity=".07" />
    <path d="M12 68 Q42 53 67 71 T128 63 V94 H12Z" fill="#0b1020" opacity=".2" />
    <text x="70" y="49" text-anchor="middle" dominant-baseline="central" font-size="42">${symbol}</text>
  </svg>`;
}

function TrophyMark({ medal }) {
  return html`<svg class=${`trophy-mark trophy-mark-${medal}`} viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h10v3h4v3a5 5 0 0 1-4 4.87A6 6 0 0 1 13 17v2h4v2H7v-2h4v-2a6 6 0 0 1-4-3.13A5 5 0 0 1 3 9V6h4V3Zm-2 5v1a3 3 0 0 0 2.18 2.88A8.5 8.5 0 0 1 7 8H5Zm14 0h-2v0a8.5 8.5 0 0 1-.18 3.88A3 3 0 0 0 19 9V8Z"/></svg>`;
}

function BadgeCounts({ counts, compact = false }) {
  const medals = [['oro', 'Oro'], ['plata', 'Plata'], ['bronce', 'Bronce']];
  return html`<div class=${`badge-counts ${compact ? 'badge-counts-compact' : ''}`}>
    ${medals.map(([medal, label]) => html`
      <span class=${`badge-count badge-count-${medal}`} key=${medal}>
        <${TrophyMark} medal=${medal} />
        <span>${label}</span>
        <b>${Number(counts?.[medal]) || 0}</b>
      </span>
    `)}
  </div>`;
}

function BadgeProgress({ points = 0, superGoldCount = 0 }) {
  const total = Math.max(0, Math.floor(Number(points) || 0));
  const current = badgeLevelForPoints(total);
  const next = BADGE_LEVELS.find((level) => level.threshold > total) || null;
  const previousThreshold = current?.threshold || 0;
  const progress = next
    ? Math.max(0, Math.min(100, ((total - previousThreshold) / (next.threshold - previousThreshold)) * 100))
    : 100;
  const pointsTowardNext = Math.max(0, total - previousThreshold);
  return html`<section class=${`badge-progress-card ${current ? `badge-progress-${current.className}` : ''}`} aria-label="Progreso de insignias">
    <div class="badge-progress-heading"><span>INSIGNIA ACTUAL</span><strong>${current?.label || 'Aún sin insignia'}</strong></div>
    <strong class="badge-progress-points">${total.toLocaleString('es-ES')} puntos de progreso acumulado</strong>
    <div class="badge-progress-track" role="progressbar" aria-valuemin="0" aria-valuemax=${next ? next.threshold - previousThreshold : 100_000} aria-valuenow=${next ? pointsTowardNext : total}>
      <i style=${{ width: `${progress}%` }}></i>
    </div>
    <span class="badge-progress-next">${next ? `Hacia ${next.label}: ${pointsTowardNext.toLocaleString('es-ES')} / ${(next.threshold - previousThreshold).toLocaleString('es-ES')} puntos · faltan ${(next.threshold - total).toLocaleString('es-ES')}` : 'Super Oro activo mientras mantengas al menos 100.000 puntos acumulados.'}</span>
    <span class="badge-progress-next">Reinicio: 1ro de cada mes. Los marcadores de los juegos y las salas se reinician; los puntos obtenidos hasta ese momento se dividen a la mitad para el proceso de insignias.</span>
    ${Number(superGoldCount) > 0 && html`<span class="badge-progress-history">Super Oro alcanzado ${Number(superGoldCount)} ${Number(superGoldCount) === 1 ? 'vez' : 'veces'}</span>`}
  </section>`;
}

function pickQuestion(previousId) {
  let id = Math.floor(Math.random() * QUESTION_BANK.length);
  if (QUESTION_BANK.length > 1 && id === previousId) id = (id + 1 + Math.floor(Math.random() * (QUESTION_BANK.length - 1))) % QUESTION_BANK.length;
  return id;
}

// Shared clients derive the same concrete question from replayable round state.
// This avoids peers proposing different random questions for the same round.
function deterministicSharedQuestionId(round, previousId, length, modeSalt) {
  const count = Math.max(1, Number(length) || 1);
  if (count === 1) return 0;
  const safeRound = Math.max(1, Math.floor(Number(round) || 1));
  const seed = (Math.imul(safeRound, 2654435761) + (Number(modeSalt) || 0)) >>> 0;
  let id = seed % count;
  if (id === previousId) id = (id + 1) % count;
  return id;
}

// Multiple-choice rounds rotate through the authored categories so a shared
// room cannot appear stuck in the first (Geography) section of the question bank.
function deterministicChoiceQuestionId(round, previousId) {
  const safeRound = Math.max(1, Math.floor(Number(round) || 1));
  const categories = [...new Set(MULTIPLE_CHOICE_BASE.map((item) => item.c))];
  if (!categories.length) return 0;

  const previousBaseIndex = Number.isInteger(previousId)
    ? Math.floor(previousId / QUESTIONS_PER_BASE) : -1;
  const previousCategory = MULTIPLE_CHOICE_BASE[previousBaseIndex]?.c || '';
  let categoryIndex = (safeRound - 1) % categories.length;
  if (categories.length > 1 && categories[categoryIndex] === previousCategory) {
    categoryIndex = (categoryIndex + 1) % categories.length;
  }
  const category = categories[categoryIndex];
  const categoryBaseIndexes = [];
  MULTIPLE_CHOICE_BASE.forEach((item, index) => {
    if (item.c === category) categoryBaseIndexes.push(index);
  });
  if (!categoryBaseIndexes.length) return 0;

  let itemIndex = Math.floor((safeRound - 1) / categories.length) % categoryBaseIndexes.length;
  let baseIndex = categoryBaseIndexes[itemIndex];
  if (baseIndex === previousBaseIndex && categoryBaseIndexes.length > 1) {
    itemIndex = (itemIndex + 1) % categoryBaseIndexes.length;
    baseIndex = categoryBaseIndexes[itemIndex];
  }
  let variant = (safeRound * 37 + 17) % QUESTIONS_PER_BASE;
  let id = baseIndex * QUESTIONS_PER_BASE + variant;
  if (id === previousId) id = baseIndex * QUESTIONS_PER_BASE + ((variant + 1) % QUESTIONS_PER_BASE);
  return id;
}

function shuffle(array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

// Cada cliente prepara un mazo mezclado una sola vez. En multijugador se
// comparte el id concreto de la pregunta elegida, así todos usan la misma.
function nextWrittenQuestionId(previousId) {
  const length = WRITTEN_QUESTION_BANK.length;
  if (!length) return 0;
  let id = Math.floor(Math.random() * length);
  if (length > 1 && id === previousId) id = (id + 1) % length;
  return id;
}

function pickWrittenQuestion(previousId) {
  return nextWrittenQuestionId(previousId);
}

function deterministicWrittenQuestionId(round, previousId) {
  const baseCount = BASE_QUESTIONS.length;
  if (!baseCount || !QUESTIONS_PER_BASE) return 0;
  const safeRound = Math.max(1, Math.floor(Number(round) || 1));
  const previousBase = Number.isInteger(previousId) ? Math.floor(previousId / QUESTIONS_PER_BASE) : -1;
  let baseIndex = (safeRound - 1) % baseCount;
  if (baseCount > 1 && baseIndex === previousBase) baseIndex = (baseIndex + 1) % baseCount;
  let variant = (safeRound * 37 + 17) % QUESTIONS_PER_BASE;
  let id = baseIndex * QUESTIONS_PER_BASE + variant;
  if (id === previousId) {
    variant = (variant + 1) % QUESTIONS_PER_BASE;
    id = baseIndex * QUESTIONS_PER_BASE + variant;
  }
  return id;
}

function pickOrderQuestion(previousId) {
  let id = Math.floor(Math.random() * ORDER_QUESTION_BANK.length);
  if (ORDER_QUESTION_BANK.length > 1 && id === previousId) id = (id + 1 + Math.floor(Math.random() * (ORDER_QUESTION_BANK.length - 1))) % ORDER_QUESTION_BANK.length;
  return id;
}

// La partida local tiene su propio orden aleatorio y evita la pregunta que está
// activa en sala, además de no repetir la pregunta local anterior.
function pickSoloQuestion(length, previousId, roomQuestionId) {
  if (!Number.isInteger(length) || length < 1) return 0;
  let id = Math.floor(Math.random() * length);
  for (let tries = 0; tries < length && (id === previousId || id === roomQuestionId); tries++) {
    id = (id + 1) % length;
  }
  return id;
}

function SoloSimonPanel() {
  const [game, setGame] = useState(SAVED_SOLO_SIMON.game);
  const [input, setInput] = useState(SAVED_SOLO_SIMON.input);
  const [flash, setFlash] = useState(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    try { window.localStorage.setItem(SOLO_SIMON_STORAGE_KEY, JSON.stringify({ game, input })); }
    catch { /* The local game remains available until this page closes. */ }
  }, [game, input]);

  useEffect(() => {
    if (!['preview', 'handoff', 'ready', 'active'].includes(game.phase)) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(timer);
  }, [game.phase, game.round]);

  useEffect(() => {
    if (game.phase === 'preview') {
      const timer = setTimeout(() => setGame((current) => current.phase === 'preview'
        ? { ...current, phase: 'handoff', deadline: Date.now() + SOLO_SIMON_TURN_PAUSE_MS }
        : current), Math.max(0, game.previewEndsAt - Date.now()));
      return () => clearTimeout(timer);
    }
    if (game.phase === 'handoff') {
      const timer = setTimeout(() => setGame((current) => current.phase === 'handoff'
        ? { ...current, phase: 'ready', deadline: Date.now() + SOLO_SIMON_START_TURN_MS }
        : current), Math.max(0, game.deadline - Date.now()));
      return () => clearTimeout(timer);
    }
    if (game.phase === 'ready' || game.phase === 'active') {
      const expectedPhase = game.phase;
      const timer = setTimeout(() => setGame((current) => {
        if (current.phase !== expectedPhase) return current;
        const hearts = Math.max(0, (Number(current.hearts) || 3) - 1);
        const result = hearts === 0 ? 'lost' : expectedPhase === 'ready' ? 'startTimeout' : 'timeout';
        return { ...current, hearts, phase: 'mistake', result };
      }), Math.max(0, game.deadline - Date.now()));
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [game.phase, game.round, game.previewEndsAt, game.deadline]);

  useEffect(() => {
    if (game.phase !== 'mistake') return undefined;
    const timer = setTimeout(() => {
      setInput([]);
      setGame((current) => {
        if (current.phase !== 'mistake') return current;
        if (Number(current.hearts) <= 0) return { ...current, phase: 'complete' };
        return {
          ...current,
          phase: 'preview',
          previewEndsAt: Date.now() + current.sequence.length * SOLO_SIMON_PREVIEW_STEP_MS,
          deadline: 0,
          result: '',
        };
      });
    }, SOLO_SIMON_TURN_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [game.phase, game.round, game.sequence]);

  useEffect(() => {
    if (game.phase !== 'roundResult') return undefined;
    const timer = setTimeout(() => {
      setInput([]);
      setGame((current) => {
        if (current.phase !== 'roundResult') return current;
        const items = SIMON_MODE_ITEMS[current.mode];
        return {
          ...current,
          phase: 'preview',
          round: current.round + 1,
          sequence: [...current.sequence, items[Math.floor(Math.random() * items.length)]],
          previewEndsAt: Date.now() + (current.sequence.length + 1) * SOLO_SIMON_PREVIEW_STEP_MS,
          deadline: 0,
          result: '',
        };
      });
    }, SOLO_SIMON_TURN_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [game.phase, game.round]);

  function startMode(modeName) {
    const items = SIMON_MODE_ITEMS[modeName];
    if (!items) return;
    setInput([]);
    setFlash(null);
    setGame({
      phase: 'preview', mode: modeName, round: 1,
      sequence: [items[Math.floor(Math.random() * items.length)]],
      previewEndsAt: Date.now() + SOLO_SIMON_PREVIEW_STEP_MS, deadline: 0, hearts: 3, result: '',
      points: Math.max(0, Number(game.points) || 0),
    });
  }

  function beginTurn() {
    if (game.phase !== 'ready') return;
    setInput([]);
    setGame((current) => current.phase === 'ready'
      ? { ...current, phase: 'active', deadline: Date.now() + SOLO_SIMON_TURN_MS }
      : current);
  }

  function abandonSoloGame() {
    setInput([]);
    setFlash(null);
    setGame({ phase: 'chooseMode', mode: '', round: 0, sequence: [], previewEndsAt: 0, deadline: 0, hearts: 3, result: '', points: Math.max(0, Number(game.points) || 0) });
  }

  function passQuestion() {
    const items = SIMON_MODE_ITEMS[game.mode] || [];
    if (!items.length || game.phase === 'chooseMode' || game.phase === 'complete') return;
    const nextRound = game.round >= 5 ? 1 : game.round + 1;
    const sequence = nextRound === 1
      ? [items[Math.floor(Math.random() * items.length)]]
      : [...game.sequence, items[Math.floor(Math.random() * items.length)]];
    setInput([]);
    setFlash(null);
    setGame((current) => ({
      ...current,
      phase: 'preview',
      round: nextRound,
      sequence,
      previewEndsAt: Date.now() + sequence.length * SOLO_SIMON_PREVIEW_STEP_MS,
      deadline: 0,
      hearts: nextRound === 1 ? 3 : current.hearts,
      result: '',
    }));
  }

  function pressItem(value) {
    if (game.phase !== 'active') return;
    const next = [...input, value];
    const correct = game.sequence[next.length - 1] === value;
    if (!correct) {
      const flashId = {};
      setFlash({ id: flashId, value, result: correct ? 'correct' : 'incorrect' });
      setTimeout(() => setFlash((current) => current?.id === flashId ? null : current), correct ? 550 : 1_400);
      if (!correct) {
        setInput([]);
        setGame((current) => {
        if (current.phase !== 'active') return current;
        const hearts = Math.max(0, (Number(current.hearts) || 3) - 1);
          return { ...current, hearts, phase: 'mistake', result: hearts === 0 ? 'lost' : 'incorrect' };
        });
        return;
      }
    }
    if (next.length === game.sequence.length) {
      if (game.round >= 5) setGame((current) => ({ ...current, phase: 'complete', result: 'won', points: (Number(current.points) || 0) + 100 }));
      else setGame((current) => ({ ...current, phase: 'roundResult', result: 'correct', points: (Number(current.points) || 0) + 100 }));
      setInput([]);
      return;
    }
    setInput(next);
    setGame((current) => current.phase === 'active'
      ? { ...current, deadline: Date.now() + SOLO_SIMON_TURN_MS }
      : current);
  }

  const items = SIMON_MODE_ITEMS[game.mode] || [];
  const previewIndex = game.phase === 'preview' && now < game.previewEndsAt
    ? Math.min(game.sequence.length - 1, Math.floor(Math.max(0, now - game.previewEndsAt + game.sequence.length * SOLO_SIMON_PREVIEW_STEP_MS) / SOLO_SIMON_PREVIEW_STEP_MS))
    : -1;
  const remaining = Math.max(0, (game.deadline || 0) - now);

  return html`<section class="question-card simon-card simon-solo-card" aria-live="polite">
    <div class="simon-heading">
      <div class="simon-heading-copy"><span class="simon-kicker">SIMÓN DICE · JUGADOR 1 VS MÁQUINA</span><strong class="simon-round">${game.phase === 'chooseMode' ? 'Elige el modo' : `Ronda ${Math.min(game.round, 5)} de 5`}</strong></div>
      <div class="simon-heading-actions">
        ${game.phase !== 'chooseMode' && game.phase !== 'complete' && html`<button type="button" class="simon-skip-button" onClick=${passQuestion}>PASAR PREGUNTA</button>`}
        ${game.phase !== 'chooseMode' && game.phase !== 'complete' && html`<button type="button" class="simon-solo-abandon-button" onClick=${abandonSoloGame}>ABANDONAR PARTIDA</button>`}
        <strong class="simon-clock">${['handoff', 'ready', 'active'].includes(game.phase) ? `${Math.ceil(remaining / 1000)}s` : Array.from({ length: 3 }, (_, index) => index < game.hearts ? '♥' : '♡').join(' ')}</strong>
      </div>
    </div>
    ${game.phase === 'chooseMode' ? html`
      <div class="simon-lobby">
        <div class="simon-lobby-title">¿Qué quieres memorizar?</div>
        <p class="simon-lobby-copy">Practica cinco rondas. Elige una modalidad para empezar; esta partida local no da insignias.</p>
        <span class="simon-status-line" role="status">Puntos locales acumulados: ${Math.max(0, Number(game.points) || 0)}</span>
        <div class="simon-mode-grid">
          ${Object.entries(SIMON_MODE_LABELS).map(([modeName, label]) => html`<button type="button" class="simon-mode-choice" onClick=${() => startMode(modeName)} key=${modeName}>${label}</button>`)}
        </div>
      </div>
    ` : html`
      <div class="simon-instruction" role="status">${game.phase === 'preview' ? 'Memoriza la secuencia…' : game.phase === 'handoff' ? 'Cambio de turno…' : game.phase === 'ready' ? 'Pulsa para iniciar tu turno antes de que acabe el tiempo.' : game.phase === 'roundResult' ? '¡Correcto! El siguiente turno comienza en 5 segundos…' : game.phase === 'mistake' ? game.result === 'startTimeout' ? 'No iniciaste el turno a tiempo; pierdes un corazón.' : '¡Fallaste! Pierdes un corazón; observa la secuencia otra vez…' : game.phase === 'active' ? 'Repite la secuencia; tienes 3 segundos entre cada selección' : game.result === 'won' ? '¡Completaste las cinco rondas!' : 'Se acabó el tiempo.'}</div>
      <div class="simon-board-wrap">
        <div class=${`simon-board simon-board-${game.mode}`} aria-label=${`Opciones de ${SIMON_MODE_LABELS[game.mode] || 'Simón dice'}`}>
          ${items.map((value, index) => {
            const selected = flash?.value === value;
            const failed = selected && flash.result === 'incorrect';
            const correctFlash = selected && flash.result === 'correct';
            const lit = game.phase === 'preview' && previewIndex >= 0 && game.sequence[previewIndex] === value;
            const feedbackClass = failed ? 'is-incorrect' : correctFlash ? 'is-correct' : lit ? 'is-lit' : '';
            return html`<button type="button" class=${`simon-pad simon-pad-${SIMON_COLORS[index]} ${feedbackClass} ${game.mode === 'colors' ? 'simon-pad-color-only' : ''}`} aria-label=${String(value)} disabled=${game.phase !== 'active'} onClick=${() => pressItem(value)} key=${String(value)}>${game.mode === 'colors' ? '' : html`<span class="simon-pad-label">${value}</span>`}</button>`;
          })}
        </div>
      </div>
      ${game.phase === 'ready' && html`<button type="button" class="simon-start-turn-button" onClick=${beginTurn}>INICIAR TURNO · ${Math.ceil(remaining / 1000)} s</button>`}
      <div class="simon-status-line" role="status">${game.phase === 'mistake' ? html`<span class="simon-life-loss"><strong>−1 VIDA</strong><span>Te quedan ${game.hearts} ${game.hearts === 1 ? 'vida' : 'vidas'}</span></span>` : game.phase === 'active' ? `Tu secuencia: ${input.length} de ${game.sequence.length} · ${Math.ceil(remaining / 1000)} segundos` : game.phase === 'ready' ? `Tienes 10 segundos para iniciar; si no, pierdes un corazón.` : game.phase === 'handoff' ? `El siguiente turno empieza en ${Math.ceil(remaining / 1000)} segundos.` : game.phase === 'preview' ? `Observa los ${SIMON_MODE_LABELS[game.mode]?.toLowerCase() || 'elementos'}; cada elemento se resalta durante 3 segundos.` : game.phase === 'roundResult' ? 'Ronda superada. El siguiente turno empieza en 5 segundos.' : `Modo: ${SIMON_MODE_LABELS[game.mode] || ''}`} · ${Math.max(0, Number(game.points) || 0)} puntos locales</div>
    `}
    ${game.phase === 'complete' && html`
      <div class="simon-result-backdrop" onClick=${(event) => { if (event.target === event.currentTarget) abandonSoloGame(); }}>
        <section class="simon-result-dialog" role="dialog" aria-modal="true" aria-labelledby="solo-simon-result-title">
          <button type="button" class="result-window-close" aria-label="Cerrar resultado" title="Cerrar resultado" onClick=${abandonSoloGame}>×</button>
          <span class="simon-result-emoji" aria-hidden="true">${game.result === 'won' ? '😊' : '😢'}</span>
          <h2 class="simon-result-title" id="solo-simon-result-title">${game.result === 'won' ? '¡Lo lograste!' : 'Fin de la partida'}</h2>
          <p class="simon-result-copy">${game.result === 'won' ? 'Completaste las cinco rondas.' : 'Perdiste tus tres corazones. Cada error o tiempo agotado resta una vida.'} · ${SIMON_MODE_LABELS[game.mode]}</p>
          <strong class="simon-result-points">PUNTOS LOCALES · ${Math.max(0, Number(game.points) || 0)}</strong>
          <div class="simon-queue-actions">
            <button type="button" class="simon-queue-button" onClick=${abandonSoloGame}>ELEGIR MODO</button>
            <button type="button" class="simon-start-button" onClick=${() => startMode(game.mode)}>JUGAR DE NUEVO</button>
          </div>
        </section>
      </div>
    `}
  </section>`;
}

function HowToPlay({ mode, solo }) {
  let copy = '';
  if (mode === 'written') {
    copy = solo
      ? 'Escribe la respuesta antes de que termine el minuto; las letras se revelan poco a poco. Partida local: sin puntos, insignias ni Top 10.'
      : 'Escribe la respuesta antes de que termine el minuto. Las letras se revelan poco a poco y el primer acierto gana hasta 100 puntos.';
  } else if (mode === 'choice') {
    copy = solo
      ? 'Elige la respuesta correcta entre cuatro opciones antes de que termine el minuto. Partida local: sin puntos, insignias ni Top 10.'
      : 'Elige una de cuatro opciones. El primer acierto gana hasta 100 puntos; cada pregunta dura un minuto.';
  } else if (mode === 'word') {
    copy = solo
      ? 'Adivina la palabra que relaciona las tres imágenes; a los 30 segundos aparece la letra inicial. Tienes un minuto. Partida local, sin recompensas.'
      : 'Adivina la palabra que relaciona las tres imágenes. A los 30 segundos aparece la letra inicial; el primer acierto gana puntos.';
  } else if (mode === 'order') {
    copy = solo
      ? 'Ordena las letras para descubrir la palabra. A los 30 segundos aparece la letra inicial; tienes un minuto. Partida local, sin recompensas.'
      : 'Ordena las letras para descubrir la palabra. A los 30 segundos aparece la letra inicial; el primer acierto gana puntos.';
  } else if (mode === 'simon' && solo) {
    copy = 'Juegas como Jugador 1 contra la máquina: elige colores, números o palabras y repite su secuencia. La máquina resalta cada elemento 2 segundos; espera 3 segundos y tendrás 5 para iniciar el turno. Tienes 3 segundos entre selecciones; cada fallo o tiempo agotado resta un corazón. Sin puntos, insignias ni Top 10.';
  } else if (mode === 'simon') {
    copy = 'En multijugador solo juegan Jugador 1 y Jugador 2; no interviene la máquina. Pidan turno: los dos primeros de la cola juegan y los demás pueden esperar o mirar. Ambos lanzan el dado y quien saque más elige colores, números o palabras. Jugador 1 empieza eligiendo una tecla; después, en cada turno, el jugador repite toda la secuencia en orden y añade una tecla nueva. Cada tecla se muestra durante 2,2 segundos y hay 15 segundos para completar el turno. Cada ronda perdida resta una vida; las 3 vidas persisten durante la partida. Gana quien llegue a 3 rondas ganadas o cuando el rival pierda sus 3 vidas. El resultado permanece 5 segundos antes de la siguiente ronda. Quien gane 3 rondas recibe 100 puntos.';
  } else if (mode === 'stop') {
    copy = solo
      ? 'Juega localmente: elige categorías, completa respuestas que empiecen con la letra sorteada y pulsa STOP. Cada partida tiene 5 rondas; tus puntos se guardan solo en esta serie local.'
      : 'Únete para jugar (máximo 5). Cada serie tiene 5 rondas de 3 minutos o hasta que alguien pulse STOP. Al detenerse la ronda, el reloj para y cada jugador revisa todas las respuestas; la siguiente ronda empieza cuando todos marquen YA REVISÉ TODO. Las respuestas válidas únicas dan 100 puntos y las repetidas, 50; las vacías o con letra incorrecta valen 0. Al empezar una serie nueva, el marcador de esa sala se reinicia.';
  } else if (mode === 'billiards') {
    copy = solo
      ? 'Duelo local contra la máquina. La partida comienza con la bola blanca en la cocina. Elige tu bola, apunta a una tronera y ajusta ángulo y potencia. Si la blanca toca una bola rival, pierdes el turno aunque emboques una bola; el rival recibe la blanca en mano y puede colocarla en cualquier espacio libre. Emboca tus siete bolas y luego la negra para ganar 100 puntos locales; si metes la negra antes, pierdes.'
      : 'Dos puestos: ambos jugadores lanzan el dado; quien saque más elige primero cualquiera de los cuatro colores (rojo, azul, verde o amarillo), y el rival elige un color distinto. Quien ganó el dado comienza con la bola blanca en la cocina. Si la blanca toca una bola rival, pierdes el turno aunque emboques una bola; el rival recibe la blanca en mano y puede colocarla en cualquier espacio libre. Emboca tus siete bolas y luego la negra para ganar 100 puntos; si metes la negra antes, pierdes. Tres victorias seguidas aplican una pausa de 15 minutos.'
  } else if (mode === 'radio') {
    copy = 'Pide canciones con el formato “pido [tema] de [artista]” (sin comas), consulta la lista compartida y conversa por el chat de Un Chin de Radio. El audio no se reproduce automáticamente: cuando haya una canción sonando, pulsa ESCUCHAR RADIO para poder oírla. Usa DAME VOZ para pedir la palabra y participa en los concursos: la primera respuesta correcta gana los puntos o el artículo anunciados.';
  } else if (mode === 'domino') {
    copy = solo
      ? 'Juega una partida local contra la máquina. En partidas de dos, coloca una ficha que coincida con un extremo; si no tienes jugada, roba una ficha y conserva el turno hasta poder jugar o vaciar el pozo. Si el pozo está vacío y no puedes jugar, pasa. En un tranque gana quien tenga menos puntos en sus fichas y recibe los puntos de las fichas del rival; si empatan, nadie suma. Capicúa añade 25 puntos. La práctica local no cambia tus puntos ni insignias compartidos.'
      : 'Dominó para 2 o 4 jugadores; con cuatro, los puestos 1 y 3 forman equipo contra 2 y 4. La primera ficha es el doble más alto disponible: doble 6, o el siguiente doble descendente si no está en las manos; quien lo tiene abre la ronda con esa ficha. En partidas de dos, si no puedes jugar, roba una ficha y conserva el turno hasta poder jugar o vaciar el pozo; luego pasa si sigues sin jugada. Con cuatro no se roba: si no puedes jugar, pasa. Si nadie puede jugar, hay tranque: gana el jugador o equipo con menos puntos en sus fichas y suma los puntos de las fichas rivales; si empatan, nadie suma. Capicúa añade 25 puntos. El primero en llegar a 200 gana 300 puntos para cada integrante; esos puntos cuentan para el progreso general de insignias.';
  } else if (mode === 'poker') {
    copy = solo
      ? 'Juegas contra la máquina. Empiezas con 500 puntos; apuesta 5 en la primera ronda y luego 10, 25, 50, 100 o todo. Puedes pasar o abandonar; los puntos ganados cuentan para el progreso de insignias, no hay premios directos por alcanzar una meta de fichas.'
      : 'Mesa de hasta 4 jugadores. Cada jugador empieza con 500 puntos. Se reparten 4 cartas, después hasta 7; la carta común se revela tras la primera apuesta y la quinta carta. Apuesta inicial obligatoria: 5; luego 10, 25, 50, 100 o todo. Paso no añade apuesta; abandono retira de la mano. Las apuestas extra de 10 al par negro y 10 a la tripleta se acumulan. No hay meta de fichas para ganar: los puntos ganados cuentan para el progreso general de insignias.';
  }
  return html`<details class="how-to-play" key=${`${mode}-${solo ? 'solo' : 'room'}`}>
    <summary>${mode === 'radio' ? 'NOTAS' : '¿Cómo se juega?'}</summary>
    <p>${copy}</p>
  </details>`;
}

class RadioRoomErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: '' };
  }

  componentDidCatch(error) {
    this.setState({ error: String(error?.stack || error?.message || error || 'Error desconocido') });
  }

  render(props, state) {
    if (state.error) return html`<section class="question-card radio-quiz-panel" role="alert" style=${{ alignContent: 'center', justifyItems: 'center', textAlign: 'center', padding: '20px' }}>
      <strong class="radio-quiz-question">NO SE PUDO CARGAR UN CHIN DE RADIO</strong>
      <pre class="radio-quiz-status" style=${{ maxWidth: '100%', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', textAlign: 'left' }}>${state.error}</pre>
      <button type="button" class="radio-quiz-close" onClick=${() => props.onRetry?.()}>REINTENTAR RADIO</button>
      <button type="button" class="radio-quiz-close" onClick=${() => window.location.reload()}>RECARGAR APP</button>
    </section>`;
    return props.children;
  }
}

class AppErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: '', copyStatus: '' };
  }

  componentDidCatch(error) {
    this.setState({ error: String(error?.stack || error?.message || error || 'Error desconocido'), copyStatus: '' });
  }

  async copyError() {
    const text = String(this.state.error || '');
    if (!text) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        this.setState({ copyStatus: 'Detalle copiado. Pégalo aquí en el chat.' });
        return;
      }
    } catch { /* Use the selectable field below in embedded browsers. */ }
    const field = document.getElementById('app-error-details');
    let copied = false;
    if (field) {
      field.focus();
      field.select();
      try { copied = document.execCommand('copy'); } catch { copied = false; }
    }
    this.setState({ copyStatus: copied
      ? 'Detalle copiado. Pégalo aquí en el chat.'
      : 'No se pudo copiar automáticamente. El detalle está seleccionado: mantén pulsado y elige Copiar.' });
  }

  render(props, state) {
    if (state.error) return html`<main role="alert" style=${{
      boxSizing: 'border-box', width: '100%', height: '100%', overflow: 'auto',
      padding: '18px', color: '#fff', background: '#111827', fontFamily: 'system-ui, sans-serif',
    }}>
      <h1 style=${{ margin: '0 0 10px', color: '#ff7185', fontSize: '18px' }}>La app encontró un error</h1>
      <p style=${{ margin: '0 0 10px', color: '#d1dced', fontSize: '12px' }}>Copia el detalle o selecciónalo para compartirlo y corregir la causa:</p>
      <textarea id="app-error-details" readonly value=${state.error} onFocus=${(event) => event.currentTarget.select()} aria-label="Detalle técnico del error" style=${{
        boxSizing: 'border-box', display: 'block', width: '100%', minHeight: '150px', margin: '0 0 10px', padding: '9px',
        resize: 'vertical', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', color: '#fff', background: '#0b1220',
        border: '1px solid #536783', borderRadius: '7px', font: '11px/1.4 ui-monospace, monospace', userSelect: 'text',
      }}></textarea>
      <div style=${{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
        <button type="button" onClick=${() => this.copyError()} style=${{
          minHeight: '36px', padding: '0 12px', border: '1px solid #80bdff', borderRadius: '8px',
          color: '#f4f7ff', background: '#17334d', fontWeight: '800', cursor: 'pointer',
        }}>COPIAR DETALLE</button>
        <button type="button" onClick=${() => window.location.reload()} style=${{
          minHeight: '36px', padding: '0 12px', border: '0', borderRadius: '8px',
          color: '#18210f', background: '#a9f36b', fontWeight: '800', cursor: 'pointer',
        }}>RECARGAR APP</button>
        <span role="status" style=${{ color: '#d1dced', fontSize: '11px' }}>${state.copyStatus}</span>
      </div>
    </main>`;
    return props.children;
  }
}

function App() {
  const room = useSession(session);
  const [game, dispatch] = useReducer(gameReducer, INITIAL_STATE);
  const [writtenGame, dispatchWritten] = useReducer(writtenReducer, WRITTEN_INITIAL_STATE);
  const [savedWrittenTop, setSavedWrittenTop] = useState(readSavedWrittenTop);
  const [wordGame, dispatchWord] = useReducer(wordReducer, WORD_INITIAL_STATE);
  const [orderGame, dispatchOrder] = useReducer(orderReducer, ORDER_INITIAL_STATE);
  const [simonRoomStates, dispatchSimon] = useReducer(SIMON_ROOMS_REDUCER, makeRoomStateMap(SIMON_INITIAL_STATE, SIMON_ROOM_IDS));
  const [pokerRoomStates, dispatchPoker] = useReducer(POKER_ROOMS_REDUCER, makeRoomStateMap(POKER_INITIAL_STATE, POKER_ROOM_IDS));
  const [stopRoomStates, dispatchStop] = useReducer(STOP_ROOMS_REDUCER, makeRoomStateMap(STOP_INITIAL_STATE, STOP_ROOM_IDS));
  const [stopSoloGame, dispatchStopSolo] = useReducer(soloStopReducer, readSavedSoloStopState());
  const [radioGame, dispatchRadio] = useReducer(radioReducer, RADIO_INITIAL_STATE);
  const [goldPure, dispatchGoldPure] = useReducer(goldPureReducer, GOLD_PURE_INITIAL_STATE);
  const [stopBackup, setStopBackup] = useState(readSavedStopState);
  const [stopOfflineGame, setStopOfflineGame] = useState(null);
  const [mode, setMode] = useState(() => SAVED_APP_VIEW?.mode || 'home');
  const [offlineLocalSession, setOfflineLocalSession] = useState(false);
  const [offlineModeNotice, setOfflineModeNotice] = useState('');
  const [roomSelections, setRoomSelections] = useState({ simon: 1, stop: 1, poker: 1, billiards: 1, domino: 1 });
  const [dominoAbandonAction, setDominoAbandonAction] = useState(null);
  const dominoAbandonRegisterRef = useRef(null);
  if (!dominoAbandonRegisterRef.current) {
    dominoAbandonRegisterRef.current = (action) => setDominoAbandonAction(() => action || null);
  }
  const selectedSimonRoomId = SIMON_ROOM_IDS[(roomSelections.simon || 1) - 1] || SIMON_ROOM_ID;
  const selectedStopRoomId = STOP_ROOM_IDS[(roomSelections.stop || 1) - 1] || STOP_ROOM_ID;
  const selectedPokerRoomId = POKER_ROOM_IDS[(roomSelections.poker || 1) - 1] || POKER_ROOM_ID;
  const selectedBilliardsRoomId = BILLIARDS_ROOM_IDS[(roomSelections.billiards || 1) - 1] || BILLIARDS_ROOM_ID;
  const selectedDominoRoomId = DOMINO_ROOM_IDS[(roomSelections.domino || 1) - 1] || DOMINO_ROOM_ID;
  const simonGame = simonRoomStates[selectedSimonRoomId] || { ...SIMON_INITIAL_STATE, roomId: selectedSimonRoomId };
  const pokerGame = pokerRoomStates[selectedPokerRoomId] || { ...POKER_INITIAL_STATE, roomId: selectedPokerRoomId };
  const stopSharedGame = stopRoomStates[selectedStopRoomId] || { ...STOP_INITIAL_STATE, roomId: selectedStopRoomId };
  const billiardsGame = goldPure.billiardsRooms?.[selectedBilliardsRoomId] || { ...BILLIARDS_INITIAL_STATE, roomId: selectedBilliardsRoomId };
  const dominoGame = goldPure.dominoRooms?.[selectedDominoRoomId] || { ...DOMINO_INITIAL_STATE, roomId: selectedDominoRoomId };
  const [hasChosenEntryGame, setHasChosenEntryGame] = useState(false);
  const [dismissedRoomTrivia, setDismissedRoomTrivia] = useState('');
  const [pendingRoomMode, setPendingRoomMode] = useState('');
  const [lateJoin, setLateJoin] = useState(null);
  const [pendingGame, setPendingGame] = useState('');
  const [forceStartNotice, setForceStartNotice] = useState('');
  const [isSolo, setIsSolo] = useState(() => !!SAVED_APP_VIEW?.isSolo);
  const [spectatorMode, setSpectatorMode] = useState(false);
  const [lightTheme, setLightTheme] = useState(() => {
    try { return window.localStorage.getItem('trivia-theme') === 'light'; }
    catch { return false; }
  });
  const [roomAccentColors, setRoomAccentColors] = useState(readSavedRoomAccentColors);
  const [roomAccentPickerOpen, setRoomAccentPickerOpen] = useState(false);
  const [profileLightTheme, setProfileLightTheme] = useState(() => {
    try {
      const saved = window.localStorage.getItem('trivia-profile-theme-v1');
      if (saved === 'light') return true;
      if (saved === 'dark') return false;
    } catch { /* Use the app theme for the initial profile appearance. */ }
    return lightTheme;
  });
  const [holidayMusicOn, setHolidayMusicOn] = useState(() => {
    try {
      const saved = window.localStorage.getItem('trivia-holiday-jingle');
      if (saved !== null) return saved === 'on';
    } catch { /* Try session storage if persistent storage is unavailable. */ }
    try {
      const saved = window.sessionStorage.getItem('trivia-holiday-jingle');
      if (saved !== null) return saved === 'on';
    } catch { /* Use the default preference for this visit. */ }
    return true;
  });
  const [holidayLightsOn, setHolidayLightsOn] = useState(() => {
    try { return window.localStorage.getItem('trivia-holiday-lights') !== 'off'; }
    catch { return true; }
  });
  const [holidayAudioMessage, setHolidayAudioMessage] = useState('');
  const [soloGame, dispatchSolo] = useReducer(soloChoiceReducer, restoreGameState(INITIAL_STATE, SAVED_LOCAL_TRIVIA.choice));
  const [soloWrittenGame, dispatchSoloWritten] = useReducer(soloWrittenReducer, restoreGameState(WRITTEN_INITIAL_STATE, SAVED_LOCAL_TRIVIA.written));
  const [soloWordGame, dispatchSoloWord] = useReducer(soloWordReducer, restoreGameState(WORD_INITIAL_STATE, SAVED_LOCAL_TRIVIA.word));
  const [soloOrderGame, dispatchSoloOrder] = useReducer(soloOrderReducer, restoreGameState(ORDER_INITIAL_STATE, SAVED_LOCAL_TRIVIA.order));
  const [fallbackWrittenGame, dispatchFallbackWritten] = useReducer(soloWrittenReducer, WRITTEN_INITIAL_STATE);
  const [writtenFallbackActive, setWrittenFallbackActive] = useState(false);
  const [writtenDraft, setWrittenDraft] = useState('');
  const [wordDraft, setWordDraft] = useState('');
  const [wordMessage, setWordMessage] = useState('');
  const [orderDraft, setOrderDraft] = useState('');
  const [orderMessage, setOrderMessage] = useState('');
  const [stopDraft, setStopDraft] = useState(readSavedStopDraft);
  const stopDraftRoundRef = useRef(0);
  const [stopNotice, setStopNotice] = useState('');
  const [simonInput, setSimonInput] = useState([]);
  const [simonFlash, setSimonFlash] = useState(null);
  const [simonNotice, setSimonNotice] = useState('');
  const [simonPendingAction, setSimonPendingAction] = useState(null);
  const [simonResultVisible, setSimonResultVisible] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [roomClockOffset, setRoomClockOffset] = useState(0);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [playersOpen, setPlayersOpen] = useState(false);
  const [roomPresence, setRoomPresence] = useState({});
  const [radioMentionNotification, setRadioMentionNotification] = useState(null);
  const [radioListening, setRadioListening] = useState(false);
  const [radioRetryKey, setRadioRetryKey] = useState(0);
  const [lobbyChatOpen, setLobbyChatOpen] = useState(false);
  const [lobbyChatPlayersOpen, setLobbyChatPlayersOpen] = useState(false);
  const [lobbyChatDraft, setLobbyChatDraft] = useState('');
  const [lobbyChatFontStep, setLobbyChatFontStep] = useState(() => {
    try {
      const saved = Number(window.localStorage.getItem('trivia-lobby-chat-font-step-v1'));
      return Number.isInteger(saved) ? Math.max(0, Math.min(3, saved)) : 0;
    } catch { return 0; }
  });
  const [lobbyChatNotice, setLobbyChatNotice] = useState('');
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false);
  const [writtenPresence, setWrittenPresence] = useState({});
  // The room nickname is stored under a stable device-wide key, so it can be
  // restored even before WebXDC has assigned this page an address.
  const [entryNameDraft, setEntryNameDraft] = useState(() => readRememberedEntryCredential()?.name || readRememberedEntryName() || readEntryName() || String(session.selfName || '').trim().slice(0, 24));
  const [entryKeyDraft, setEntryKeyDraft] = useState(() => readRememberedEntryCredential()?.key || '');
  const [rememberEntryCredentials, setRememberEntryCredentials] = useState(true);
  const [entryNewPinDraft, setEntryNewPinDraft] = useState('');
  const [entryNewPinConfirmDraft, setEntryNewPinConfirmDraft] = useState('');
  const [entryMode, setEntryMode] = useState('recover');
  const [entryInviteIdDraft, setEntryInviteIdDraft] = useState('');
  const [hasEntered, setHasEntered] = useState(() => !!readSignedInSession(window.webxdc?.selfAddr || ''));
  const [hasEnteredWaitingRoom, setHasEnteredWaitingRoom] = useState(() => !!readSignedInSession(window.webxdc?.selfAddr || ''));
  const [entryNotice, setEntryNotice] = useState('');
  const [adminRecoveryOpen, setAdminRecoveryOpen] = useState(false);
  const [adminRecoverySecretDraft, setAdminRecoverySecretDraft] = useState('');
  const [adminRecoveryNewKeyDraft, setAdminRecoveryNewKeyDraft] = useState('');
  const [adminRecoveryConfirmDraft, setAdminRecoveryConfirmDraft] = useState('');
  const [adminRecoveryNotice, setAdminRecoveryNotice] = useState('');
  const [profilePlayer, setProfilePlayer] = useState(null);
  const [storeOpen, setStoreOpen] = useState(false);
  const [adminDonorPreviewOpen, setAdminDonorPreviewOpen] = useState(false);
  const [donationCodeNotice, setDonationCodeNotice] = useState('');
  const [generatedDonationCode, setGeneratedDonationCode] = useState('');
  const [cosmeticPreview, setCosmeticPreview] = useState(null);
  const [adminUserPreview, setAdminUserPreview] = useState(false);
  const [adminAccessOpen, setAdminAccessOpen] = useState(() => window.location.hash === '#admin');
  const [adminAccessNameDraft, setAdminAccessNameDraft] = useState(OFFICIAL_ADMIN_NICK);
  const [adminAccessProfileKeyDraft, setAdminAccessProfileKeyDraft] = useState('');
  const [adminPanelOpen, setAdminPanelOpen] = useState(false);
  const [adminDeleteProfileId, setAdminDeleteProfileId] = useState('');
  const [adminPointsOpen, setAdminPointsOpen] = useState(false);
  const [profileBackupNotice, setProfileBackupNotice] = useState('');
  const [profileBackupDownload, setProfileBackupDownload] = useState(null);
  const [profileBackupText, setProfileBackupText] = useState('');
  const [profileBackupImporting, setProfileBackupImporting] = useState(false);
  const [adminPointsTarget, setAdminPointsTarget] = useState('');
  const [adminPointsAmount, setAdminPointsAmount] = useState('100');
  const [adminPointsNotice, setAdminPointsNotice] = useState('');
  const [adminDonationTarget, setAdminDonationTarget] = useState('');
  const [adminDonationNotice, setAdminDonationNotice] = useState('');
  const [adminDeleteConfirmId, setAdminDeleteConfirmId] = useState('');
  const [adminDeleteNotice, setAdminDeleteNotice] = useState('');
  const [adminClearTrialConfirm, setAdminClearTrialConfirm] = useState(false);
  const [adminClearTrialNotice, setAdminClearTrialNotice] = useState('');
  const [adminAccessNotice, setAdminAccessNotice] = useState('');
  const [adminAccessKeyDraft, setAdminAccessKeyDraft] = useState('');
  const [adminAccessKeyConfirmDraft, setAdminAccessKeyConfirmDraft] = useState('');
  const [adminKeyDraft, setAdminKeyDraft] = useState('');
  const [adminKeyConfirmDraft, setAdminKeyConfirmDraft] = useState('');
  const [adminCurrentSecretDraft, setAdminCurrentSecretDraft] = useState('');
  const [adminKeyNotice, setAdminKeyNotice] = useState('');
  const [adminRequestPrompt, setAdminRequestPrompt] = useState(null);
  const [hubAnnouncementEditorOpen, setHubAnnouncementEditorOpen] = useState(false);
  const [hubAnnouncementDraft, setHubAnnouncementDraft] = useState('');
  const [hubAnnouncementNotice, setHubAnnouncementNotice] = useState('');
  const [appSuggestionDraft, setAppSuggestionDraft] = useState('');
  const [appFeedbackNotice, setAppFeedbackNotice] = useState('');
  const [profileNotice, setProfileNotice] = useState('');
  const [profileAdminMessageCopyNotice, setProfileAdminMessageCopyNotice] = useState('');
  const [profileLikeNotice, setProfileLikeNotice] = useState('');
  const [profileColorsOpen, setProfileColorsOpen] = useState(false);
  const [pendingProfileLike, setPendingProfileLike] = useState('');
  const [localMessage, setLocalMessage] = useState('');
  const [liveGuesses, setLiveGuesses] = useState([]);
  const [profileNameDraft, setProfileNameDraft] = useState('');
  const [adminNickSecretDraft, setAdminNickSecretDraft] = useState('');
  const [adminNickSecretOpen, setAdminNickSecretOpen] = useState(false);
  const [pendingProfileName, setPendingProfileName] = useState('');
  const [profilePinDraft, setProfilePinDraft] = useState('');
  const [profileCredentialOpen, setProfileCredentialOpen] = useState(false);
  const [profileCredentialCurrentDraft, setProfileCredentialCurrentDraft] = useState('');
  const [profileCredentialDraft, setProfileCredentialDraft] = useState('');
  const [profileCredentialConfirmDraft, setProfileCredentialConfirmDraft] = useState('');
  const [profileCredentialNotice, setProfileCredentialNotice] = useState('');
  const [profilePinConfigured, setProfilePinConfigured] = useState(false);
  const [profilePinUnlocked, setProfilePinUnlocked] = useState(true);
  const [profilePinNotice, setProfilePinNotice] = useState('');
  const [profileRadioIdOpen, setProfileRadioIdOpen] = useState(false);
  const [profileRadioIdNotice, setProfileRadioIdNotice] = useState('');
  const [adminProfileMessageOpen, setAdminProfileMessageOpen] = useState(false);
  const [adminProfileMessageDraft, setAdminProfileMessageDraft] = useState('');
  const [adminProfileMessageNotice, setAdminProfileMessageNotice] = useState('');
  const [adminProfileMessageTarget, setAdminProfileMessageTarget] = useState('');
  const [profilePvDraft, setProfilePvDraft] = useState('');
  const [profilePvNotice, setProfilePvNotice] = useState('');
  const [profileReadMessageIds, setProfileReadMessageIds] = useState(() => readProfileReadMessages(session.selfAddr || currentClientId()));
  const [profileDeletedMessageIds, setProfileDeletedMessageIds] = useState(() => readProfileDeletedMessages(session.selfAddr || currentClientId()));
  const [economyNotice, setEconomyNotice] = useState('');
  const [paypalDonationNoticeText, setPaypalDonationNoticeText] = useState('');
  const [roomGiftPresentation, setRoomGiftPresentation] = useState(null);
  const [economyNoticeToast, setEconomyNoticeToast] = useState(null);
  const answerStreamRef = useRef(null);
  const profileBackupDownloadUrlRef = useRef('');
  const lobbyChatListRef = useRef(null);
  const lobbyChatLastSentRef = useRef(0);
  const backNavigationAllowedRef = useRef(false);
  const backGuardDepthRef = useRef(0);
  const leaveRoomBeforeNavigationRef = useRef(null);
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const adminRoleSeenRef = useRef(false);
  const seenEconomyGiftRef = useRef('');
  const seenEconomyThanksRef = useRef('');
  const seenLobbyStickerSoundsRef = useRef(new Set());
  const lobbyStickerSoundsInitializedRef = useRef(false);
  const seenRadioMentionMessagesRef = useRef(new Set());
  const radioMentionHistoryInitializedRef = useRef(false);
  const entrySoundPlayedRef = useRef('');
  const notifiedAdminRequestsRef = useRef(new Set());
  const writtenPresenceRef = useRef({});
  const adminPresenceSeenRef = useRef(new Set());
  const adminPresenceSoundReadyRef = useRef(false);
  const radioMentionTimerRef = useRef(null);
  const writtenGameRef = useRef(writtenGame);
  const goldPureRef = useRef(goldPure);
  const badgeCycleWatermarkRef = useRef('');
  writtenPresenceRef.current = writtenPresence;
  writtenGameRef.current = writtenGame;
  goldPureRef.current = goldPure;
  useEffect(() => () => {
    if (profileBackupDownloadUrlRef.current) URL.revokeObjectURL(profileBackupDownloadUrlRef.current);
  }, []);

  const holidayAudioRef = useRef(null);
  const holidayMusicEnabledRef = useRef(holidayMusicOn);
  holidayMusicEnabledRef.current = holidayMusicOn;
  const holidayAutoStartedRef = useRef(false);
  const holidayAutoStartPendingRef = useRef(false);
  const holidayManualStartRef = useRef(false);
  const holidayPlaylistRef = useRef([]);
  const holidayTrackIndexRef = useRef(0);
  const holidayHubActiveRef = useRef(false);
  const holidayRunRef = useRef(0);
  const entryNameInputRef = useRef(null);
  const profileNameInputRef = useRef(null);
  const profileCredentialRequestRef = useRef('');
  const adminRecoveryRequestRef = useRef('');
  const adminIdentityRequestRef = useRef('');
  const pendingAdminSecretRef = useRef('');
  const explicitSoloRef = useRef(false);
  const entryProfileSentRef = useRef('');
  const entryRegistrationRequestRef = useRef('');
  const entryRegistrationInviteRef = useRef('');
  const entryProfileRequestRef = useRef('');
  const autoEntryAttemptRef = useRef('');
  const autoProfileOpenedRef = useRef(false);
  const profileDeviceRegistrationRef = useRef('');
  const triviaSelectionRequestRef = useRef(0);
  const roomEntryRef = useRef('');
  const localIdentity = currentClientId();
  const addr = session.selfAddr || localIdentity;
  const economyIdentity = goldPure.profileByAddr?.[session.selfAddr || localIdentity] || session.selfAddr || localIdentity;
  function equippedForAddress(address) {
    const identity = String(address || '');
    const profileId = String(goldPure.profileByAddr?.[identity] || '');
    return {
      ...(goldPure.economy?.equipped?.[identity] || {}),
      ...(profileId && profileId !== identity ? goldPure.economy?.equipped?.[profileId] || {} : {}),
    };
  }
  const localInventory = goldPure.economy?.inventories?.[economyIdentity] || {};
  const localEquipped = equippedForAddress(session.selfAddr || localIdentity);
  const storedDonationClaim = goldPure.donationClaims?.[economyIdentity] || null;
  const localDonationClaim = storedDonationClaim?.status === 'open' && storedDonationClaim.key && storedDonationClaim.openedBy
    ? storedDonationClaim
    : storedDonationClaim?.status === 'chosen' || storedDonationClaim?.status === 'closed' ? storedDonationClaim : null;
  // The donor catalog is available only to the profile that redeemed its key.
  // Admin status alone never grants access; verify both the claim and its key record.
  const localDonationClaimAuthorized = !!localDonationClaim
    && localDonationClaim.status === 'open'
    && !!session.selfAddr
    && localDonationClaim.openedBy === session.selfAddr
    && goldPure.donationKeys?.[localDonationClaim.key]?.claimedBy === economyIdentity;
  const liveCosmeticPreview = cosmeticPreview && cosmeticPreview.expiresAt > Date.now()
    ? SHOP_ITEMS.find((item) => item.id === cosmeticPreview.itemId) || null
    : null;
  if (liveCosmeticPreview?.apply) localEquipped[liveCosmeticPreview.apply] = liveCosmeticPreview.id;
  const ownedChatStickers = SHOP_ITEMS.filter((item) => item.category === 'sticker' && Number(localInventory[item.id]) > 0);
  const localCanUseDjSound = isSharedAppAdministrator(goldPure, session.selfAddr || localIdentity)
    || !!goldPure.radio?.djs?.[session.selfAddr || localIdentity];
  const localSoundId = localEquipped.sound === 'v2-sonido-dj' && !localCanUseDjSound
    ? '' : localEquipped.sound || '';
  const appRegistration = session.selfAddr ? goldPure.appRegistrations?.[session.selfAddr] || null : null;
  const officialAdminProfileId = accountIdFromName(OFFICIAL_ADMIN_NICK);
  const canBootstrapOfficialAdmin = !goldPure.adminCredential
    && !goldPure.appProfiles?.[officialAdminProfileId]
    && !(goldPure.sharedAdmins || []).length
    && !goldPure.primaryAdmin;
  const recoverProfile = entryMode === 'recover'
    ? findProfileByName(goldPure.appProfiles, entryNameDraft)?.profile || null
    : null;
  const officialAdminCanRecover = normalizeProfileName(entryNameDraft) === normalizeProfileName(OFFICIAL_ADMIN_NICK)
    && !!goldPure.adminCredential;
  const legacyPinUpdateRequired = !!recoverProfile
    && (Number(recoverProfile.pinDigits) !== 8 || Number(recoverProfile.pinVersion) !== 3);
  const legacyPinLength = Number(recoverProfile?.pinDigits) === 6 ? 6 : Number(recoverProfile?.pinDigits) === 8 ? 8 : 4;
  const needsEntry = !hasEntered;
  const economyGiftEvents = goldPure.economy?.giftEvents || [];
  const economyGiftThanks = goldPure.economy?.giftThanks || [];
  // Use session.js's replayable shared roster for the trivia room. Local
  // heartbeat state must not decide the shared EN SALA count.
  const writtenModeVisible = !isSolo && (mode === 'written'
    || ['active', 'resolved', 'timeout'].includes(writtenGame.phase));
  const writtenRoomPlayers = [...(writtenGame.players || [])];
  const writtenRoomIds = new Set(writtenRoomPlayers.map((player) => player.addr));
  Object.entries(writtenPresence).forEach(([addr, player]) => {
    if (!writtenRoomIds.has(addr)) {
      writtenRoomIds.add(addr);
      writtenRoomPlayers.push({ addr, name: player.name || 'Jugador' });
    }
  });
  const writtenLocalAddr = session.selfAddr || localIdentity;
  if (hasEntered && writtenModeVisible && writtenLocalAddr && !writtenRoomIds.has(writtenLocalAddr)) {
    writtenRoomPlayers.push({
      addr: writtenLocalAddr,
      name: readEntryName(session.selfAddr) || entryNameDraft || session.selfName || 'Jugador',
    });
  }
  const appPresenceRoomKey = isSolo ? `solo:${mode}` : mode === 'home' ? 'lobby'
    : mode === 'written' ? WRITTEN_ROOM_ID
      : mode === 'radio' ? RADIO_ROOM_ID
        : mode === 'simon' ? selectedSimonRoomId
          : mode === 'stop' ? selectedStopRoomId
            : mode === 'poker' ? selectedPokerRoomId
              : mode === 'billiards' ? selectedBilliardsRoomId
                : mode === 'domino' ? selectedDominoRoomId
                  : `trivia:${mode}`;
  // Count each active device address separately. Grouping by nickname/profile can
  // hide a person who is present on a second device, or guests sharing a fallback name.
  const realtimeRoomPlayers = Object.values(roomPresence)
    .filter((player) => player.roomKey === appPresenceRoomKey)
    .map((player) => ({ addr: player.addr, name: player.name || 'Jugador' }));
  const realtimeRoomIds = new Set(realtimeRoomPlayers.map((player) => player.addr));
  if (hasEntered && hasEnteredWaitingRoom && !isSolo && mode !== 'home' && localIdentity && !realtimeRoomIds.has(localIdentity)) {
    realtimeRoomPlayers.push({
      addr: localIdentity,
      name: readEntryName(session.selfAddr) || entryNameDraft || session.selfName || 'Jugador',
    });
  }
  const roomAccentKey = isSolo ? `solo:${appPresenceRoomKey}` : appPresenceRoomKey;
  const roomAccentColor = roomAccentColors[roomAccentKey] || '';
  const realtimePresenceAvailable = typeof window.webxdc?.joinRealtimeChannel === 'function';
  const roomPlayersBeforeEntry = (isSolo || offlineLocalSession) ? [] : (
    (room.players && room.players.length > 0)
      ? room.players
      : (realtimeRoomPlayers.length > 0 ? realtimeRoomPlayers : [{ addr: localIdentity, name: nameFor(localIdentity, session.selfName) }])
  );
  const roomPlayers = (isSolo || offlineLocalSession) ? [] : (
    roomPlayersBeforeEntry.length > 0 ? roomPlayersBeforeEntry : [{ addr: localIdentity, name: nameFor(localIdentity, session.selfName) }]
  );
  // STOP solo uses local state; multiplayer continues to read the shared room log.
  const stopSoloActive = isSolo && mode === 'stop';
  const stopOfflineForRoom = stopOfflineGame?.roomId === selectedStopRoomId ? stopOfflineGame : null;
  const stopBaseGame = stopSoloActive ? stopSoloGame : stopOfflineForRoom || stopSharedGame;
  const stopGame = stopBaseGame;
  const stopViewGame = stopBaseGame;
  const stopOfflineAddrRef = useRef('');
  useEffect(() => {
    if (!session.selfAddr) return;
    const rememberedCredential = readRememberedEntryCredential();
    const savedName = rememberedCredential?.name || readEntryName(session.selfAddr);
    const rememberedName = rememberedCredential?.name || readRememberedEntryName();
    if (isSharedAppAdministrator(goldPure, session.selfAddr)) {
      // The shared profile name is authoritative for the admin account. A
      // device-local saved nickname may belong to an older, unrelated login.
      const adminDisplayName = game.profileNames?.[session.selfAddr]?.name
        || OFFICIAL_ADMIN_NICK;
      rememberSignedInSession(session.selfAddr, accountIdFromName(OFFICIAL_ADMIN_NICK), adminDisplayName);
      setEntryNameDraft(adminDisplayName);
      setEntryKeyDraft('');
      setEntryNotice('');
      setHasEntered(true);
      // A reload should restore the last screen, not put a profile modal over
      // Radio or the waiting room. Fresh admin entry still opens the profile.
      if (!hasEntered && SAVED_APP_VIEW?.entered === true) {
        // Restore the last saved room/game without placing the profile modal over it.
        autoProfileOpenedRef.current = true;
        setHasEnteredWaitingRoom(true);
        setProfilePlayer(null);
      } else {
        openSelfProfile(adminDisplayName);
      }
      return;
    }
    const savedSession = readSignedInSession(addr);
    const linkedProfileId = goldPure.profileByAddr?.[addr] || '';
    if (savedSession && linkedProfileId === savedSession.profileId && goldPure.appProfiles?.[linkedProfileId]) {
      const restoredName = String(savedSession.name || goldPure.appProfiles[linkedProfileId].name || '').trim();
      if (restoredName) setEntryNameDraft(restoredName);
      setHasEntered(true);
      setHasEnteredWaitingRoom(true);
      setProfilePlayer(null);
      autoProfileOpenedRef.current = true;
      return;
    }
    if (rememberedCredential) {
      setEntryNameDraft(rememberedCredential.name);
      setEntryKeyDraft(rememberedCredential.key);
      setEntryMode('recover');
      return;
    }
    if (savedName) {
      try { window.localStorage.setItem(LOCAL_ENTRY_NAME_KEY, savedName); } catch { /* Keep the saved profile usable for this session. */ }
      const profileId = goldPure.profileByAddr?.[session.selfAddr] || accountIdFromName(savedName);
      const savedProfile = goldPure.appProfiles?.[profileId] || null;
      if (savedProfile && (Number(savedProfile.pinDigits) !== 8 || Number(savedProfile.pinVersion) !== 3)) {
        setEntryMode('recover');
        setEntryNameDraft(savedProfile.name || savedName);
        setEntryKeyDraft('');
        setEntryNewPinDraft('');
        setEntryNewPinConfirmDraft('');
        setEntryNotice('Actualiza tu clave a 8 caracteres para continuar.');
        setHasEntered(false);
      } else {
        // A locally remembered nickname is not proof of a shared profile login.
        // Keep the name as a convenience, but show the registration/recovery window.
        setEntryNameDraft(savedProfile?.name || savedName);
        setEntryMode('recover');
        setEntryKeyDraft('');
        setEntryNotice(savedProfile
          ? 'Escribe la clave de 8 caracteres de tu perfil para continuar.'
          : 'Recupera un perfil existente o crea uno nuevo para entrar.');
        setHasEntered(false);
      }
    } else if (rememberedName) {
      setEntryNameDraft((current) => current || rememberedName);
    } else if (session.selfName) {
      setEntryNameDraft((current) => current || String(session.selfName).trim().slice(0, 24));
    }
  }, [session.selfAddr, session.selfName, goldPure.profileByAddr, goldPure.appProfiles, goldPure.sharedAdmins]);

  useEffect(() => {
    const addr = session.selfAddr;
    const remembered = readRememberedEntryCredential();
    if (!addr || !remembered || !rememberEntryCredentials || hasEntered || entryMode !== 'recover'
      || isSharedAppAdministrator(goldPure, addr)) return;

    const match = findProfileByName(goldPure.appProfiles, remembered.name);
    const profile = match?.profile;
    if (!profile) return; // Wait until this conversation's shared profile history has replayed.
    if (Number(profile.pinDigits) !== 8 || Number(profile.pinVersion) !== 3) {
      setEntryNotice('Tu perfil guardado necesita actualizar su clave para continuar.');
      return;
    }

    const signature = `${addr}:${accountIdFromName(remembered.name)}:${remembered.key}`;
    if (autoEntryAttemptRef.current === signature || entryProfileRequestRef.current) return;
    autoEntryAttemptRef.current = signature;
    setEntryNameDraft(remembered.name);
    setEntryKeyDraft(remembered.key);
    setEntryNotice('Entrando con el perfil guardado…');
    const requestId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    entryProfileRequestRef.current = requestId;

    hashPlayerCredential(remembered.key, remembered.name).then((pinHash) => {
      if (session.selfAddr !== addr || entryProfileRequestRef.current !== requestId) return;
      try {
        session.send({
          type: 'playerProfileLogin',
          profileId: accountIdFromName(remembered.name),
          name: remembered.name,
          pinHash,
          pinDigits: 8,
          pinVersion: 3,
          requestId,
        });
        window.setTimeout(() => {
          if (entryProfileRequestRef.current !== requestId) return;
          entryProfileRequestRef.current = '';
          setEntryNotice('La sala todavía no respondió. Tus credenciales siguen guardadas; pulsa RECUPERAR PERFIL para reintentar.');
        }, 10_000);
      } catch {
        entryProfileRequestRef.current = '';
        setEntryNotice('No se pudo enviar el acceso automático. Tus credenciales siguen guardadas; pulsa RECUPERAR PERFIL para reintentar.');
      }
    }).catch(() => {
      if (entryProfileRequestRef.current !== requestId) return;
      entryProfileRequestRef.current = '';
      setEntryNotice('No se pudo comprobar la clave guardada en este dispositivo.');
    });
  }, [session.selfAddr, goldPure.appProfiles, goldPure.profileByAddr, goldPure.sharedAdmins,
    hasEntered, rememberEntryCredentials, entryMode]);

  useEffect(() => {
    if (!needsEntry || !entryNameInputRef.current) return undefined;
    const input = entryNameInputRef.current;
    const frame = requestAnimationFrame(() => input.focus());
    return () => cancelAnimationFrame(frame);
  }, [needsEntry]);

  useEffect(() => {
    if (!hasEntered || !session.selfAddr || offlineLocalSession) return;
    try { session.send({ type: 'radioChatSessionStart', roomId: RADIO_ROOM_ID }); }
    catch { /* The first Radio visit can establish the baseline as a fallback. */ }
  }, [hasEntered, session.selfAddr, offlineLocalSession]);

  useEffect(() => {
    if (!hasEntered || (session.selfAddr && !appRegistration)
      || (session.selfAddr && isSharedAppAdministrator(goldPure, session.selfAddr))) return undefined;
    const name = (readEntryName(session.selfAddr) || String(entryNameDraft || '')).trim().replace(/\s+/g, ' ').slice(0, 24);
    if (!name) return undefined;
    const signature = `${session.selfAddr || ''}:${name}`;
    if (session.selfAddr && entryProfileSentRef.current === signature) return undefined;
    const requestId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    let attempts = 0;
    let retryTimer = null;
    let cancelled = false;
    const sendName = () => {
      if (cancelled) return;
      attempts += 1;
      if (!window.webxdc || !window.webxdc.selfAddr) {
        if (attempts < 120) retryTimer = window.setTimeout(sendName, 500);
        return;
      }
      try {
        session.send({ type: 'profileName', name, requestId });
        entryProfileSentRef.current = `${window.webxdc.selfAddr}:${name}`;
      } catch {
        if (attempts < 120) retryTimer = window.setTimeout(sendName, 500);
      }
    };
    sendName();
    return () => { cancelled = true; if (retryTimer) clearTimeout(retryTimer); };
  }, [hasEntered, session.selfAddr, entryNameDraft, appRegistration, goldPure.sharedAdmins, goldPure.profileByAddr]);

  useEffect(() => {
    const addr = session.selfAddr;
    const check = addr ? goldPure.appProfileChecks?.[addr] : null;
    if (!check || !entryProfileRequestRef.current || check.requestId !== entryProfileRequestRef.current) return;
    entryProfileRequestRef.current = '';
    if (!check.available) {
      offlineLocalSessionActive = false;
      setOfflineLocalSession(false);
      setHasEntered(false);
      setHasEnteredWaitingRoom(false);
      setEntryKeyDraft('');
      setEntryNotice(check.reason || 'Nombre o clave incorrecta');
      return;
    }
    const wasAdminRecovery = adminRecoveryRequestRef.current === check.requestId;
    if (wasAdminRecovery) {
      adminRecoveryRequestRef.current = '';
      setAdminRecoveryOpen(false);
      setAdminRecoverySecretDraft('');
      setAdminRecoveryNewKeyDraft('');
      setAdminRecoveryConfirmDraft('');
      setAdminRecoveryNotice('Perfil recuperado y acceso de admin activado.');
      setAdminPanelOpen(true);
    }
    const recoveredName = String(check.name || '').trim();
    offlineLocalSessionActive = false;
    setOfflineLocalSession(false);
    setOfflineModeNotice('');
    if (addr && check.profileId) rememberSignedInSession(addr, check.profileId, recoveredName);
    let entryCredentialSaved = false;
    if (!wasAdminRecovery) {
      if (rememberEntryCredentials) {
        entryCredentialSaved = rememberEntryCredential(recoveredName, entryKeyDraft);
        if (entryCredentialSaved) rememberEntryName(recoveredName);
      } else {
        clearRememberedEntryCredential();
      }
    }
    setEntryNameDraft(recoveredName);
    rememberEntryName(recoveredName);
    try {
      window.localStorage.setItem(LOCAL_ENTRY_NAME_KEY, recoveredName);
      window.localStorage.setItem(PLAYER_NAME_STORAGE_KEY, recoveredName);
      if (session.selfAddr) window.localStorage.setItem(profileNameStorageKey(session.selfAddr), recoveredName);
    } catch { /* Keep the recovered profile name in memory for this visit. */ }
    setEntryKeyDraft('');
    setEntryNewPinDraft('');
    setEntryNewPinConfirmDraft('');
    setEntryNotice(wasAdminRecovery
      ? 'Perfil compartido recuperado.'
      : rememberEntryCredentials
        ? entryCredentialSaved ? 'Perfil compartido recuperado. Nick y clave guardados en este dispositivo.' : 'Perfil recuperado, pero este navegador no permitió guardar nick y clave.'
        : 'Perfil compartido recuperado.');
    setHasEntered(true);
    openSelfProfile(recoveredName);
  }, [goldPure.appProfileChecks, session.selfAddr, rememberEntryCredentials, entryKeyDraft]);

  useEffect(() => {
    const addr = session.selfAddr;
    const profileId = addr ? goldPure.profileByAddr?.[addr] : '';
    const profile = profileId ? goldPure.appProfiles?.[profileId] : null;
    if (!hasEntered || !addr || isSharedAppAdministrator(goldPure, addr) || !profile || appRegistration || profileDeviceRegistrationRef.current === addr) return;
    const requestId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    profileDeviceRegistrationRef.current = addr;
    entryRegistrationRequestRef.current = requestId;
    try {
      session.send({
        type: 'appRegister',
        name: profile.name,
        requestId,
        inviterId: entryRegistrationInviteRef.current,
      });
    } catch {
      profileDeviceRegistrationRef.current = '';
      entryRegistrationRequestRef.current = '';
    }
  }, [hasEntered, session.selfAddr, appRegistration, goldPure.profileByAddr, goldPure.appProfiles, goldPure.sharedAdmins]);

  useEffect(() => {
    const addr = session.selfAddr;
    const check = addr ? goldPure.appRegistrationChecks?.[addr] : null;
    if (!check || !entryRegistrationRequestRef.current
      || check.requestId !== entryRegistrationRequestRef.current) return;
    if (!check.available) {
      // The general app/referral registration is optional and must not revoke
      // a successfully authenticated shared player profile.
      entryRegistrationRequestRef.current = '';
      profileDeviceRegistrationRef.current = '';
      setEntryNotice(check.reason || 'El perfil está activo; no se pudo completar el registro general.');
      return;
    }
    setHasEntered(true);
    rememberEntryName(check.name || entryNameDraft);
    setEntryKeyDraft('');
    entryRegistrationInviteRef.current = '';
    setEntryInviteIdDraft('');
    setEntryNotice('');
  }, [goldPure.appRegistrationChecks, session.selfAddr]);

  useEffect(() => {
    if (!hasEntered || mode !== 'simon' || isSolo || offlineLocalSession) return;
    const name = nameFor(session.selfAddr || localIdentity, session.selfName || entryNameDraft || 'Jugador');
    try { session.send({ type: 'simonRoomJoin', name, roomId: selectedSimonRoomId }); }
    catch { /* The shared-send queue retries after WebXDC assigns identity. */ }
  }, [hasEntered, mode, isSolo, offlineLocalSession, session.selfAddr, session.selfName, entryNameDraft, selectedSimonRoomId]);


  useEffect(() => {
    try { window.localStorage.setItem(SOLO_STOP_STORAGE_KEY, JSON.stringify(stopSoloGame)); }
    catch { /* Local STOP points remain available for this page session. */ }
  }, [stopSoloGame]);

  useEffect(() => {
    try { window.localStorage.setItem('trivia-theme', lightTheme ? 'light' : 'dark'); }
    catch { /* The selected theme still applies for this page session. */ }
  }, [lightTheme]);

  useEffect(() => {
    try { window.localStorage.setItem('trivia-lobby-chat-font-step-v1', String(lobbyChatFontStep)); }
    catch { /* Keep the selected size for this page session if storage is unavailable. */ }
  }, [lobbyChatFontStep]);

  useEffect(() => {
    const savedView = JSON.stringify({ mode, isSolo, entered: hasEntered });
    try { window.localStorage.setItem(APP_VIEW_STORAGE_KEY, savedView); } catch { /* Keep the current view for this page session. */ }
    try { window.sessionStorage.setItem(APP_VIEW_STORAGE_KEY, savedView); } catch { /* Local storage remains the fallback. */ }
  }, [mode, isSolo, hasEntered]);

  useEffect(() => {
    try {
      window.localStorage.setItem(LOCAL_TRIVIA_STATE_KEY, JSON.stringify({
        choice: soloGame,
        written: soloWrittenGame,
        word: soloWordGame,
        order: soloOrderGame,
      }));
    } catch { /* The local round remains playable for this page session. */ }
  }, [soloGame, soloWrittenGame, soloWordGame, soloOrderGame]);

  useEffect(() => {
    const current = Object.entries(writtenGame.ranking || {})
      .map(([id, puntos]) => ({
        id,
        nombre: String(writtenGame.scores?.[id]?.name || writtenGame.weeklyScores?.[id]?.name || 'Jugador'),
        puntos: Math.max(0, Number(puntos) || 0),
      }))
      .filter((entry) => entry.puntos > 0);
    const next = current.length ? mergeWrittenTop(readSavedWrittenTop(), current) : [];
    setSavedWrittenTop(next);
    try {
      window.localStorage.setItem(WRITTEN_TOP_STORAGE_KEY, JSON.stringify({
        week: writtenGame.scoreWeek || weekKeyFromTimestamp(Date.now()),
        entries: next,
      }));
    } catch { /* The shared ranking remains available for this session. */ }
    if (next.length > 0) {
      for (const entry of next.slice(0, 5)) {
        fetch('/api/top10', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(entry),
        }).catch(() => {});
      }
    }
  }, [writtenGame.ranking, writtenGame.scores, writtenGame.weeklyScores, writtenGame.scoreWeek]);

  useEffect(() => {
    fetch('/api/top10')
      .then((res) => res.json())
      .then((data) => {
        if (data && Array.isArray(data.top10) && data.top10.length > 0) {
          const merged = mergeWrittenTop(readSavedWrittenTop(), data.top10);
          setSavedWrittenTop(merged);
          try {
            window.localStorage.setItem(WRITTEN_TOP_STORAGE_KEY, JSON.stringify({
              week: weekKeyFromTimestamp(Date.now()),
              entries: merged,
            }));
          } catch {}
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const preference = holidayMusicOn ? 'on' : 'off';
    try { window.localStorage.setItem('trivia-holiday-jingle', preference); }
    catch { /* Fall back to session storage below. */ }
    try { window.sessionStorage.setItem('trivia-holiday-jingle', preference); }
    catch { /* Music preference still applies for this page session. */ }
  }, [holidayMusicOn]);

  useEffect(() => {
    try { window.localStorage.setItem('trivia-holiday-lights', holidayLightsOn ? 'on' : 'off'); }
    catch { /* The decoration preference still applies for this page session. */ }
  }, [holidayLightsOn]);

  useEffect(() => {
    if (!hasEntered) {
      holidayAutoStartedRef.current = false;
      holidayAutoStartPendingRef.current = false;
      return;
    }
    if (holidayAutoStartedRef.current) return;
    holidayAutoStartedRef.current = true;
    let alreadyStartedThisSession = false;
    try { alreadyStartedThisSession = window.sessionStorage.getItem(HOLIDAY_AUTO_START_SESSION_KEY) === 'yes'; }
    catch { /* In-memory guarding still prevents repeat starts during this page session. */ }
    if (alreadyStartedThisSession) return;
    try { window.sessionStorage.setItem(HOLIDAY_AUTO_START_SESSION_KEY, 'yes'); }
    catch { /* In-memory guarding still prevents repeat starts during this page session. */ }
    holidayAutoStartPendingRef.current = true;
  }, [hasEntered]);

  useEffect(() => {
    if (!holidayAudioRef.current) {
      const audio = new Audio();
      audio.preload = 'auto';
      audio.volume = 0.3;
      audio.loop = true;
      audio._holidayMusicWanted = false;
      audio.addEventListener('error', () => {
        if (!audio._holidayMusicWanted) return;
        const code = audio.error?.code;
        const reason = code === 4
          ? 'El MP3 no es compatible o villancicos.mp3 no está en la raíz del proyecto.'
          : code === 2
            ? 'No se pudo leer villancicos.mp3 desde el proyecto.'
            : 'No se pudo cargar villancicos.mp3.';
        setHolidayAudioMessage(`${reason} (error ${code || 'desconocido'}).`);
        setHolidayMusicOn(false);
      });
      holidayAudioRef.current = audio;
    }

    const audio = holidayAudioRef.current;
    if (mode !== 'home' || !hasEntered) {
      if (mode !== 'home') holidayHubActiveRef.current = false;
      audio._holidayMusicWanted = false;
      audio.pause();
      return undefined;
    }

    // Shuffle the local playlist every time this client enters the waiting room.
    if (!holidayHubActiveRef.current) {
      holidayHubActiveRef.current = true;
      holidayPlaylistRef.current = shuffle([...HOLIDAY_TRACKS]);
      holidayTrackIndexRef.current = 0;
    }

    if (!holidayMusicOn || !holidayMusicEnabledRef.current) {
      holidayAutoStartPendingRef.current = false;
      holidayManualStartRef.current = false;
      audio._holidayMusicWanted = false;
      audio.pause();
      return undefined;
    }

    const shouldStartForLogin = holidayAutoStartPendingRef.current;
    const shouldStartManually = holidayManualStartRef.current;
    holidayAutoStartPendingRef.current = false;
    holidayManualStartRef.current = false;
    if (!shouldStartForLogin && !shouldStartManually) {
      audio._holidayMusicWanted = false;
      audio.pause();
      return undefined;
    }

    audio._holidayMusicWanted = true;
    audio.volume = 0.3;
    const runId = ++holidayRunRef.current;
    let cancelled = false;
    let trackTimer = null;
    let trackVersion = 0;

    const playTrack = () => {
      if (cancelled || runId !== holidayRunRef.current || !holidayMusicEnabledRef.current || !audio._holidayMusicWanted) return;
      const playlist = holidayPlaylistRef.current;
      if (!playlist.length) return;
      const track = playlist[holidayTrackIndexRef.current % playlist.length];
      const version = ++trackVersion;
      audio.pause();
      const encodedTrackPath = track.split('/').map((part) => encodeURIComponent(part)).join('/');
      audio.src = new URL(encodedTrackPath, document.baseURI).href;
      audio.currentTime = 0;
      audio.load();

      const startTrack = () => {
        if (cancelled || runId !== holidayRunRef.current || version !== trackVersion || !holidayMusicEnabledRef.current || !audio._holidayMusicWanted) return;
        // For long compilations, use a different random segment on each entry/loop.
        randomizeAudioStart(audio);
        const playback = audio.play();
        if (playback && typeof playback.catch === 'function') playback.catch(() => {
          if (cancelled || runId !== holidayRunRef.current) return;
          setHolidayMusicOn(false);
          setHolidayAudioMessage('Pulsa el botón de música para intentar reproducir el jingle.');
        });

        trackTimer = window.setTimeout(() => {
          if (cancelled || runId !== holidayRunRef.current) return;
          audio.pause();
          holidayTrackIndexRef.current += 1;
          if (holidayTrackIndexRef.current >= holidayPlaylistRef.current.length) {
            holidayPlaylistRef.current = shuffle([...HOLIDAY_TRACKS]);
            holidayTrackIndexRef.current = 0;
          }
          playTrack();
        }, HOLIDAY_TRACK_DURATION_MS);
      };

      if (audio.readyState >= 1 && Number.isFinite(audio.duration)) startTrack();
      else audio.addEventListener('loadedmetadata', startTrack, { once: true });
    };

    playTrack();
    return () => {
      cancelled = true;
      trackVersion += 1;
      holidayRunRef.current += 1;
      if (trackTimer) window.clearTimeout(trackTimer);
      audio._holidayMusicWanted = false;
      audio.pause();
    };
  }, [mode, holidayMusicOn, hasEntered]);

  useEffect(() => {
    let updateQueue = Promise.resolve();
    let replayedUpdates = 0;
    return session.subscribe((update) => {
      updateQueue = updateQueue.then(async () => {
        replayedUpdates += 1;
        // Let the initial screen paint periodically while rebuilding a long
        // shared history; processing remains ordered and replay-safe.
        if (replayedUpdates % 40 === 0) await new Promise((resolve) => window.setTimeout(resolve, 0));
        const original = update.payload;
        if (!original) return;
        const officialAdminProfileId = accountIdFromName(OFFICIAL_ADMIN_NICK);
        const isReservedAdminProfile = original.profileId === officialAdminProfileId
          || normalizeProfileName(original.name) === normalizeProfileName(OFFICIAL_ADMIN_NICK);
        const storedAdminProfile = goldPureRef.current?.appProfiles?.[officialAdminProfileId];
        if (storedAdminProfile?.pinHash && !PROFILE_HASH_BY_ID.has(officialAdminProfileId)) {
          PROFILE_HASH_BY_ID.set(officialAdminProfileId, String(storedAdminProfile.pinHash).toLowerCase());
        }
        const storedAdminPublicKey = String(goldPureRef.current?.adminCredential?.publicKey || '');
        if (storedAdminPublicKey && !ADMIN_PUBLIC_KEYS.has(officialAdminProfileId)) {
          ADMIN_PUBLIC_KEYS.set(officialAdminProfileId, storedAdminPublicKey);
        }
        // Public profile-create events must never bootstrap or impersonate the
        // reserved administrator account. Only a profile already present in the
        // shared, replayed profile state can authenticate as P@nd@S.
        const isCanonicalAdminProfileCreate = original.type === 'playerProfileCreate'
          && original.profileId === officialAdminProfileId
          && normalizeProfileName(original.name) === normalizeProfileName(OFFICIAL_ADMIN_NICK);
        if (original.type === 'playerProfileCreate' && original.profileId && original.pinHash
          && (!isReservedAdminProfile || isCanonicalAdminProfileCreate)
          && !PROFILE_HASH_BY_ID.has(original.profileId)) {
          PROFILE_HASH_BY_ID.set(original.profileId, String(original.pinHash).toLowerCase());
        }
        const expectedProfileHash = original.profileId === officialAdminProfileId
          ? String(storedAdminProfile?.pinHash || PROFILE_HASH_BY_ID.get(officialAdminProfileId) || '').toLowerCase()
          : String(PROFILE_HASH_BY_ID.get(original.profileId) || '').toLowerCase();
        if (original.type === 'playerProfileLogin' && original._from && original.profileId
          && expectedProfileHash && expectedProfileHash === String(original.pinHash || '').toLowerCase()) {
          PROFILE_ID_BY_ADDRESS.set(original._from, original.profileId);
        }
        if (original.type === 'playerProfileCreate' && original._from && original.profileId
          && (!isReservedAdminProfile || isCanonicalAdminProfileCreate)
          && PROFILE_HASH_BY_ID.get(original.profileId) === String(original.pinHash || '').toLowerCase()) {
          PROFILE_ID_BY_ADDRESS.set(original._from, original.profileId);
        }
        const knownProfileId = PROFILE_ID_BY_ADDRESS.get(original._from || '');
        if (['adminCredentialSet', 'adminCredentialRotate', 'adminAccessAttempt', 'adminProfileCredentialReset', 'adminBootstrap'].includes(original.type)) {
          const authProfileId = ['adminProfileCredentialReset', 'adminBootstrap'].includes(original.type) ? officialAdminProfileId : knownProfileId;
          if (!await verifyAdminAuthUpdate(original, authProfileId)) return;
          const nonce = String(original.nonce || '');
          if (!nonce || ADMIN_AUTH_NONCES.has(nonce)) return;
          if (['adminCredentialSet', 'adminBootstrap'].includes(original.type) && ADMIN_PUBLIC_KEYS.has(officialAdminProfileId)) return;
          if (original.type === 'adminCredentialRotate' && ACTIVE_ADMIN_AUTH_ADDR !== original._from) return;
          ADMIN_AUTH_NONCES.add(nonce);
          if (['adminCredentialSet', 'adminCredentialRotate', 'adminBootstrap'].includes(original.type)) {
            ADMIN_PUBLIC_KEYS.set(officialAdminProfileId, String(original.publicKey || ''));
          }
          if (original.type === 'adminProfileCredentialReset' || original.type === 'adminBootstrap') {
            PROFILE_ID_BY_ADDRESS.set(String(original._from || ''), officialAdminProfileId);
            ACTIVE_ADMIN_AUTH_ADDR = original._from;
          } else {
            ACTIVE_ADMIN_AUTH_ADDR = original._from;
          }
        }
        if (original.type === 'admin_logout' && ACTIVE_ADMIN_AUTH_ADDR === original._from) {
          ACTIVE_ADMIN_AUTH_ADDR = '';
          ADMIN_UNLOCKED_KEYS.delete(String(original._from || ''));
        }
        const verifiedProfileId = PROFILE_ID_BY_ADDRESS.get(original._from || '') || knownProfileId;
        const payload = verifiedProfileId
          ? { ...original, profileId: verifiedProfileId,
            ...(original.type === 'adminProfileCredentialReset' ? { verifiedAdminRecovery: true } : {}),
            ...(original.type === 'adminBootstrap' ? { verifiedAdminBootstrap: true } : {}) }
          : original;
        const backupImportAuthorized = original.type === 'profileDataRestore'
          && (isSharedAppAdministrator(goldPureRef.current, original._from || '')
            || (ACTIVE_ADMIN_AUTH_ADDR === original._from && verifiedProfileId === officialAdminProfileId));
        const routedPayload = backupImportAuthorized ? { ...payload, verifiedBackupImport: true } : payload;
        if (routedPayload.type === 'profileDataRestore' && routedPayload.verifiedBackupImport === true
          && !badgeCycleWatermarkRef.current) {
          badgeCycleWatermarkRef.current = String(routedPayload.backup?.badgeCycle || '');
        }
        let sharedPayload = routedPayload;
        if (routedPayload.type === 'badgeCycleReset') {
          const previousCycle = badgeCycleWatermarkRef.current;
          const verified = isValidBadgeCycleReset({ badgeCycle: previousCycle }, routedPayload);
          sharedPayload = {
            ...routedPayload,
            verifiedBadgeCycleReset: verified,
            resetScoreboards: verified && !!previousCycle,
          };
          if (verified) badgeCycleWatermarkRef.current = String(routedPayload.cycle || '');
        }
        dispatch(sharedPayload);
        dispatchWritten(sharedPayload);
        dispatchWord(sharedPayload);
        dispatchOrder(sharedPayload);
        dispatchSimon(sharedPayload);
        dispatchPoker(sharedPayload);
        dispatchStop(sharedPayload);
        dispatchRadio(sharedPayload);
        dispatchGoldPure(sharedPayload);
      }).catch(() => {});
    });
  }, []);

  useEffect(() => {
    const addr = session.selfAddr;
    if (!adminAccessOpen || !addr || !isSharedAppAdministrator(goldPure, addr)) return;
    setAdminAccessNotice('');
    setAdminAccessOpen(false);
    setAdminAccessProfileKeyDraft('');
    setAdminAccessKeyDraft('');
    setAdminAccessKeyConfirmDraft('');
    setAdminPanelOpen(true);
  }, [adminAccessOpen, goldPure.sharedAdmins, session.selfAddr]);

  useEffect(() => {
    const addr = session.selfAddr;
    const requestId = adminIdentityRequestRef.current;
    const check = addr ? goldPure.appProfileChecks?.[addr] : null;
    if (!requestId || !check || check.requestId !== requestId) return;
    adminIdentityRequestRef.current = '';
    setAdminAccessProfileKeyDraft('');
    if (!check.available || check.profileId !== accountIdFromName(OFFICIAL_ADMIN_NICK)) {
      pendingAdminSecretRef.current = '';
      setAdminAccessNotice(check.reason || 'No se pudo verificar el perfil P@nd@S.');
      return;
    }
    const secret = pendingAdminSecretRef.current;
    pendingAdminSecretRef.current = '';
    authenticateAdminAccess(addr, secret);
  }, [goldPure.appProfileChecks, session.selfAddr]);

  useEffect(() => {
    const activeAdminRole = !!session.selfAddr && isSharedAppAdministrator(goldPure, session.selfAddr);
    const roleWasRevoked = adminRoleSeenRef.current && !activeAdminRole;
    adminRoleSeenRef.current = activeAdminRole;
    if (activeAdminRole) return;
    setAdminPanelOpen(false);
    setAdminUserPreview(false);
    if (adminAccessOpen) {
      setAdminAccessOpen(false);
      setAdminAccessKeyDraft('');
    }
    // A takeover revokes the old device and signs it out of the app as well.
    if (roleWasRevoked) closeAppSession();
  }, [goldPure.sharedAdmins, session.selfAddr]);

  useEffect(() => {
    const isSharedAdmin = isSharedAppAdministrator(goldPure, session.selfAddr) && !adminUserPreview;
    if (!isSharedAdmin || !session.selfAddr) {
      setAdminRequestPrompt(null);
      return;
    }
    const nextRequest = (goldPure.adminRequests || []).find((request) => (
      request.addr !== session.selfAddr && !notifiedAdminRequestsRef.current.has(request.id)
    ));
    if (!nextRequest) return;
    notifiedAdminRequestsRef.current.add(nextRequest.id);
    setAdminRequestPrompt(nextRequest);
  }, [goldPure.sharedAdmins, goldPure.adminRequests, session.selfAddr, adminUserPreview]);

  useEffect(() => {
    if (!adminRequestPrompt) return;
    const stillPending = (goldPure.adminRequests || []).some((request) => request.id === adminRequestPrompt.id);
    if (!stillPending) setAdminRequestPrompt(null);
  }, [adminRequestPrompt, goldPure.adminRequests]);
  useEffect(() => {
    const addr = session.selfAddr;
    if (!hasEntered || !addr) return;
    const profileId = goldPure.profileByAddr?.[addr] || '';
    const savedColor = readSavedProfileColor(addr);
    const rawSharedColor = (profileId ? game.profileColors?.[profileId] : '') || game.profileColors?.[addr] || '';
    const normalizedSharedColor = normalizeProfileColor(rawSharedColor);
    const targetColor = normalizedSharedColor || savedColor;
    const needsMigration = !!rawSharedColor && !!normalizedSharedColor && rawSharedColor !== normalizedSharedColor;
    const sharedProfileColor = profileId ? game.profileColors?.[profileId] : '';
    if (!targetColor || (!needsMigration && (sharedProfileColor === targetColor || game.profileColors?.[addr] === targetColor))) return;
    try { session.send({ type: 'profileColor', color: targetColor }); } catch { /* Local color remains visible until the room accepts the update. */ }
  }, [hasEntered, session.selfAddr, game.profileColors, goldPure.profileByAddr]);
  useEffect(() => {
    if (isSolo) return;
    const activeMode = ROOM_TRIVIA_MODES.has(game.triviaActiva) ? game.triviaActiva : activeSharedTriviaMode();
    if (!activeMode) return;
    if (mode !== activeMode) {
      setHasChosenEntryGame(true);
      setPendingGame('');
      const incomingGame = roomGameForMode(activeMode);
      if (incomingGame.round > 0 && incomingGame.phase !== 'idle') {
        setLateJoin({ mode: activeMode, round: incomingGame.round });
      } else {
        setLateJoin(null);
      }
      setMode(activeMode);
    }
  }, [isSolo, game.triviaActiva, game.phase, game.round,
    writtenGame.phase, writtenGame.round, wordGame.phase, wordGame.round, orderGame.phase, orderGame.round,
    mode]);
  useEffect(() => session.realtime.onMessage((message) => {
    if (!message || message.type !== 'guessPreview' || !message.guessId) return;
    const guessMode = message.gameMode === 'written' ? 'written' : 'choice';
    const expectedRound = guessMode === 'written' ? writtenGame.round : game.round;
    if (message.round !== expectedRound) return;
    const answerText = String(message.answer || '').trim().slice(0, 120);
    if (!answerText) return;
    const guess = {
      id: message.guessId,
      mode: guessMode,
      round: message.round,
      by: message._from,
      name: String(message.name || 'Jugador').slice(0, 40),
      answer: answerText,
      correct: false,
    };
    setLiveGuesses((previous) => previous.some((item) => item.id === guess.id) ? previous : [...previous, guess]);
  }), [game.round, writtenGame.round]);
  useEffect(() => session.onReset(() => {
    badgeCycleWatermarkRef.current = '';
    PROFILE_ID_BY_ADDRESS.clear();
    PROFILE_HASH_BY_ID.clear();
    ADMIN_PUBLIC_KEYS.clear();
    ADMIN_UNLOCKED_KEYS.clear();
    ADMIN_AUTH_NONCES.clear();
    ACTIVE_ADMIN_AUTH_ADDR = '';
    dispatch({ type: '__reset__' });
    dispatchWritten({ type: '__reset__' });
    dispatchWord({ type: '__reset__' });
    dispatchOrder({ type: '__reset__' });
    dispatchSimon({ type: '__reset__' });
    dispatchPoker({ type: '__reset__' });
    dispatchStop({ type: '__reset__' });
    dispatchStopSolo({ type: 'soloStopReset' });
    dispatchRadio({ type: '__reset__' });
    dispatchGoldPure({ type: '__reset__' });
    setStopOfflineGame(null);
    setStopBackup(null);
    stopOfflineAddrRef.current = '';
    try { window.localStorage.removeItem(STOP_STORAGE_KEY); } catch { /* The shared reset still takes effect. */ }
  }), []);
  useEffect(() => {
    const selfAddr = currentClientId();
    const supported = typeof window.webxdc?.joinRealtimeChannel === 'function';
    if (!hasEntered || !hasEnteredWaitingRoom || !selfAddr || !supported || isSolo || offlineLocalSession) return undefined;

    // Initial heartbeats and the presence handshake describe users already in
    // the room. Learn that baseline first, then chime only for new live arrivals.
    adminPresenceSoundReadyRef.current = false;
    const presenceSoundReadyTimer = window.setTimeout(() => {
      adminPresenceSoundReadyRef.current = true;
    }, 2_000);

    const selfName = String(game.profileNames?.[selfAddr]?.name || readEntryName(selfAddr) || session.selfName || 'Jugador').slice(0, 40);
    const presenceId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    let leaveSent = false;
    const sendPresence = () => {
      if (leaveSent) return;
      const lastSeen = Date.now();
      setRoomPresence((current) => ({ ...current, [selfAddr]: { addr: selfAddr, name: selfName, lastSeen, presenceId, roomKey: appPresenceRoomKey } }));
      try { session.realtime.send({ type: 'roomPresence', clientId: selfAddr, name: selfName, presenceId, roomKey: appPresenceRoomKey, timestamp: lastSeen }); } catch { /* Heartbeats refresh the list when realtime is available. */ }
    };
    const announceLeave = () => {
      if (leaveSent) return;
      leaveSent = true;
      try { session.realtime.send({ type: 'roomPresenceLeave', clientId: selfAddr, presenceId, roomKey: appPresenceRoomKey }); } catch { /* The inactivity timeout is the fallback. */ }
    };
    const announceUnload = () => {
      if (leaveSent) return;
      try { leaveRoomBeforeNavigationRef.current?.(); } catch { /* Durable queue cleanup is best effort during host close. */ }
      announceLeave();
    };
    const announceReturn = () => {
      leaveSent = false;
      sendPresence();
    };
    const unsubscribe = session.realtime.onMessage((message) => {
      if (!message) return;
      const addr = String(message._from || message.clientId || '');
      if (!addr || addr === selfAddr) return;
      if (message.type === 'radioDjAssignedNotice') {
        if (String(message.targetAddr || '') !== selfAddr
          || !isSharedAppAdministrator(goldPureRef.current, addr)) return;
        const noticeId = String(message.noticeId || `${addr}:${Date.now()}`);
        setRadioMentionNotification({
          id: noticeId,
          kind: 'dj-assignment',
          senderName: 'P@ND@S+',
          text: String(message.djName || 'DJ').slice(0, 40),
        });
        if (radioMentionTimerRef.current) window.clearTimeout(radioMentionTimerRef.current);
        radioMentionTimerRef.current = window.setTimeout(() => {
          setRadioMentionNotification((current) => current?.id === noticeId ? null : current);
        }, 9_000);
        return;
      }
      if (message.type === 'radioMentionNotice') {
        if (String(message.targetAddr || '') !== selfAddr) return;
        setRadioMentionNotification({
          id: String(message.noticeId || `${addr}:${Date.now()}`),
          senderName: String(message.senderName || 'Un jugador').slice(0, 40),
          text: String(message.text || '').slice(0, 140),
        });
        if (radioMentionTimerRef.current) window.clearTimeout(radioMentionTimerRef.current);
        radioMentionTimerRef.current = window.setTimeout(() => setRadioMentionNotification(null), 9_000);
        return;
      }
      if (message.type === 'roomPresenceLeave') {
        if (message.roomKey && message.roomKey !== appPresenceRoomKey) return;
        setRoomPresence((current) => {
          const player = current[addr];
          if (!player || player.roomKey !== appPresenceRoomKey
            || (message.presenceId && player.presenceId !== message.presenceId)) return current;
          const next = { ...current };
          delete next[addr];
          return next;
        });
        return;
      }
      if (message.type !== 'roomPresence' && message.type !== 'roomPresenceRequest') return;
      // Accept legacy clients that did not include a room key, while strictly
      // separating all clients that do identify their current room.
      const peerRoomKey = String(message.roomKey || message.roomId || '');
      if (peerRoomKey && peerRoomKey !== appPresenceRoomKey) return;
      // Older copies may not send a room key. Treat that heartbeat as belonging
      // to this room (the receiver asked for presence for this room) so it is not
      // immediately discarded by the EN SALA filter below.
      const presenceRoomKey = peerRoomKey || appPresenceRoomKey;
      if (message.type === 'roomPresence') {
        const seenKey = `${peerRoomKey}:${addr}`;
        const firstSeenInRoom = !adminPresenceSeenRef.current.has(seenKey);
        adminPresenceSeenRef.current.add(seenKey);
        if (firstSeenInRoom && peerRoomKey === appPresenceRoomKey && adminPresenceSoundReadyRef.current
          && isSharedAppAdministrator(goldPureRef.current, selfAddr)) {
          playCosmeticSound('v2-sonido-entrada-vip');
        }
      }
      const lastSeen = Date.now();
      setRoomPresence((current) => ({
        ...current,
        [addr]: { addr, name: String(message.name || 'Jugador').slice(0, 40), lastSeen, presenceId: message.presenceId || addr, roomKey: presenceRoomKey },
      }));
      if (message.type === 'roomPresenceRequest') {
        try { session.realtime.send({ type: 'roomPresence', clientId: selfAddr, name: selfName, presenceId, roomKey: appPresenceRoomKey, timestamp: lastSeen }); } catch { /* The next heartbeat is a fallback. */ }
      }
    });

    window.addEventListener('pagehide', announceUnload);
    window.addEventListener('beforeunload', announceUnload);
    window.addEventListener('pageshow', announceReturn);
    sendPresence();
    const requestPresence = () => {
      try { session.realtime.send({ type: 'roomPresenceRequest', name: selfName, presenceId, roomKey: appPresenceRoomKey }); }
      catch { /* Regular heartbeats still announce this player. */ }
    };
    requestPresence();
    // Repeat the handshake so peers that joined concurrently or missed the first
    // realtime packet can still exchange their current-room presence.
    const presenceRequestTimer = setInterval(requestPresence, 2_000);
    const heartbeat = setInterval(sendPresence, ROOM_PRESENCE_HEARTBEAT_MS);
    const sweep = setInterval(() => {
      const cutoff = Date.now() - ROOM_PRESENCE_TIMEOUT_MS;
      setRoomPresence((current) => {
        let changed = false;
        const next = {};
        Object.entries(current).forEach(([addr, player]) => {
          if (addr === selfAddr || player.lastSeen >= cutoff) next[addr] = player;
          else changed = true;
        });
        return changed ? next : current;
      });
    }, 1_000);
    return () => {
      window.removeEventListener('pagehide', announceUnload);
      window.removeEventListener('beforeunload', announceUnload);
      window.removeEventListener('pageshow', announceReturn);
      announceLeave();
      clearInterval(heartbeat);
      clearInterval(sweep);
      clearInterval(presenceRequestTimer);
      clearTimeout(presenceSoundReadyTimer);
      adminPresenceSoundReadyRef.current = false;
      unsubscribe();
      if (radioMentionTimerRef.current) window.clearTimeout(radioMentionTimerRef.current);
    };
  }, [hasEntered, hasEnteredWaitingRoom, isSolo, offlineLocalSession, session.selfAddr, session.selfName, game.profileNames, appPresenceRoomKey]);
  useEffect(() => {
    if (!hasEntered || !hasEnteredWaitingRoom || isSolo || offlineLocalSession || mode !== 'written') return undefined;
    const addr = session.selfAddr || localIdentity;
    const name = String(readEntryName(session.selfAddr) || entryNameDraft || session.selfName || 'Jugador').trim().slice(0, 40);
    const joinPayload = {
      type: 'JOIN_TRIVIA',
      roomId: WRITTEN_ROOM_ID,
      userId: session.selfAddr || '',
      nombre: name,
    };
    try { session.send(joinPayload); } catch { /* The shared-send queue retries once identity is ready. */ }

    const announce = () => {
      const seenAt = Date.now();
      setWrittenPresence((current) => ({ ...current, [addr]: { addr, name, seenAt } }));
      if (!session.selfAddr) return;
      try { session.realtime.send({ type: 'writtenPresence', gameMode: 'written', name }); } catch { /* Durable game state still uses session.send. */ }
    };
    const unsubscribe = session.realtime.onMessage((message) => {
      if (!message || message.gameMode !== 'written') return;
      const peer = String(message._from || '');
      if (message.type === 'writtenPresenceRequest') {
        if (session.selfAddr) {
          try { session.realtime.send({ type: 'writtenPresence', gameMode: 'written', name }); } catch { /* Next heartbeat retries presence. */ }
        }
        return;
      }
      if (message.type === 'writtenPresenceLeave') {
        if (!peer) return;
        setWrittenPresence((current) => { const next = { ...current }; delete next[peer]; return next; });
        return;
      }
      if (message.type !== 'writtenPresence' || !peer || peer === addr) return;
      setWrittenPresence((current) => ({
        ...current,
        [peer]: { addr: peer, name: String(message.name || 'Jugador').slice(0, 40), seenAt: Date.now() },
      }));
    });
    announce();
    if (session.selfAddr) {
      try { session.realtime.send({ type: 'writtenPresenceRequest', gameMode: 'written', name }); } catch { /* Heartbeats provide another opportunity. */ }
    }
    const joinedAt = Date.now();
    const heartbeat = setInterval(announce, 2_000);
    const sweep = setInterval(() => {
      const cutoff = Date.now() - 5_000;
      setWrittenPresence((current) => {
        const next = {};
        Object.entries(current).forEach(([key, player]) => { if (key === addr || player.seenAt >= cutoff) next[key] = player; });
        return Object.keys(next).length === Object.keys(current).length ? current : next;
      });
      if (session.selfAddr && Date.now() - joinedAt >= 10_000) {
        const live = writtenPresenceRef.current;
        const stale = (writtenGameRef.current.players || [])
          .filter((player) => player.addr !== addr && !live[player.addr])
          .map((player) => player.addr);
        if (stale.length) {
          try { session.send({ type: 'writtenPrune', roomId: WRITTEN_ROOM_ID, addresses: stale }); } catch { /* A later sweep can retry the shared cleanup. */ }
        }
      }
    }, 1_000);
    const leave = () => {
      if (session.selfAddr) {
        try { session.realtime.send({ type: 'writtenPresenceLeave', gameMode: 'written' }); } catch { /* Presence expires after 10 seconds. */ }
        try { session.send({ type: 'writtenLeave', roomId: WRITTEN_ROOM_ID }); } catch { /* Shared leave is best effort on page exit. */ }
      }
    };
    window.addEventListener('pagehide', leave);
    return () => {
      clearInterval(heartbeat);
      clearInterval(sweep);
      unsubscribe();
      window.removeEventListener('pagehide', leave);
    };
  }, [hasEntered, hasEnteredWaitingRoom, isSolo, mode, session.selfAddr, session.selfName, entryNameDraft, localIdentity,
    writtenGame.phase, writtenGame.round, writtenGame.questionId]);



  useEffect(() => {
    const syncBadgeCycle = () => {
      const timestamp = Date.now();
      const dueCycle = latestDueBadgeCycle(timestamp);
      if (!dueCycle || (goldPure.badgeCycle && goldPure.badgeCycle >= dueCycle)) return;
      const cycle = goldPure.badgeCycle ? nextBadgeCycleKey(goldPure.badgeCycle) : dueCycle;
      if (!cycle || cycle > dueCycle) return;
      try { session.send({ type: 'badgeCycleReset', cycle }); }
      catch { /* Any peer can retry the shared, idempotent monthly rollover. */ }
    };
    syncBadgeCycle();
    const interval = setInterval(syncBadgeCycle, 60_000);
    return () => clearInterval(interval);
  }, [goldPure.badgeCycle]);
  useEffect(() => {
    setLeaderboardOpen(false);
    setPlayersOpen(false);
    setLiveGuesses((previous) => previous.filter((guess) => (
      guess.mode === 'written' ? guess.round === writtenGame.round : guess.round === game.round
    )));
  }, [game.round, writtenGame.round]);
  useEffect(() => setWrittenDraft(''), [isSolo ? soloWrittenGame.round : writtenGame.round, fallbackWrittenGame.round]);
  useEffect(() => { setWordDraft(''); setWordMessage(''); }, [isSolo ? soloWordGame.round : wordGame.round]);
  useEffect(() => { setOrderDraft(''); setOrderMessage(''); }, [isSolo ? soloOrderGame.round : orderGame.round]);
  useEffect(() => {
    const savedAnswers = stopViewGame.answers?.[session.selfAddr]?.values
      || stopViewGame.answers?.[localIdentity]?.values;
    if (stopViewGame.phase === 'review') {
      if (stopDraftRoundRef.current !== stopViewGame.round) {
        setStopDraft(savedAnswers || readSavedStopDraft());
        stopDraftRoundRef.current = stopViewGame.round;
      }
      setStopNotice('');
      return;
    }
    if (stopViewGame.phase !== 'active') {
      setStopDraft({});
      setStopNotice('');
      stopDraftRoundRef.current = 0;
      return;
    }
    if (stopDraftRoundRef.current !== stopViewGame.round) {
      setStopDraft(savedAnswers || readSavedStopDraft());
      stopDraftRoundRef.current = stopViewGame.round;
    }
    setStopNotice('');
  }, [stopViewGame.round, stopViewGame.phase, stopViewGame.answers, session.selfAddr, localIdentity, stopSoloActive]);
  useEffect(() => {
    try { window.localStorage.setItem(STOP_DRAFT_STORAGE_KEY, JSON.stringify(stopDraft)); }
    catch { /* The current draft remains available for this page session. */ }
  }, [stopDraft]);
  useEffect(() => {
    if (stopSoloActive || !['active', 'review'].includes(stopViewGame.phase)) return undefined;
    const sender = session.selfAddr || localIdentity;
    if (!(stopViewGame.players || []).some((player) => player.addr === sender || player.addr === stopOfflineAddrRef.current)) return undefined;
    const values = Object.fromEntries((stopViewGame.categories || []).map((category) => [
      category, String(stopDraft?.[category] || '').trim().slice(0, 80),
    ]));
    const delay = stopViewGame.phase === 'review'
      ? 80
      : Math.max(1_100, Number(window.webxdc?.sendUpdateInterval) || 1_000);
    const timer = window.setTimeout(() => {
      if (stopOfflineForRoom) applyStopLocally({ type: 'stopAnswers', values });
      else sendStopUpdate({ type: 'stopAnswers', values });
    }, delay);
    return () => window.clearTimeout(timer);
  }, [stopDraft, stopViewGame.phase, stopViewGame.round, stopViewGame.categories, stopViewGame.players,
    stopSoloActive, stopOfflineForRoom, session.selfAddr, localIdentity]);
  useEffect(() => {
    if (!hasStopSnapshot(stopOfflineGame || stopSharedGame)) return;
    const snapshot = stopOfflineGame || stopSharedGame;
    try { window.localStorage.setItem(STOP_STORAGE_KEY, JSON.stringify(snapshot)); }
    catch { /* Shared STOP state still works if local storage is unavailable. */ }
    if (!stopOfflineGame) setStopBackup(stopSharedGame);
  }, [stopSharedGame, stopOfflineGame]);
  useEffect(() => {
    if (!stopOfflineGame || session.selfAddr || !hasStopSnapshot(stopSharedGame)) return;
    setStopOfflineGame((local) => {
      if (!local) return local;
      const sameRound = local.round === stopSharedGame.round;
      const sharedFinished = sameRound && local.phase === 'active' && stopSharedGame.phase === 'result';
      const sharedAdvanced = stopSharedGame.round > local.round || sharedFinished;
      const mergedPlayers = new Map((sharedAdvanced ? stopSharedGame.players : local.players).map((player) => [player.addr, player]));
      (sharedAdvanced ? local.players : stopSharedGame.players).forEach((player) => {
        if (!mergedPlayers.has(player.addr)) mergedPlayers.set(player.addr, player);
      });
      let next = local;
      if (sharedAdvanced) next = { ...stopSharedGame, players: [...mergedPlayers.values()] };
      else if (sameRound) next = {
        ...local,
        players: [...mergedPlayers.values()],
        answers: { ...(stopSharedGame.answers || {}), ...(local.answers || {}) },
        scores: { ...(stopSharedGame.scores || {}), ...(local.scores || {}) },
      };
      if (next === local) return local;
      const unchanged = next.phase === local.phase && next.round === local.round
        && JSON.stringify(next.players) === JSON.stringify(local.players)
        && JSON.stringify(next.categories) === JSON.stringify(local.categories)
        && JSON.stringify(next.answers) === JSON.stringify(local.answers)
        && JSON.stringify(next.scores) === JSON.stringify(local.scores);
      return unchanged ? local : next;
    });
  }, [stopSharedGame, stopOfflineGame, session.selfAddr]);
  useEffect(() => {
    if (!stopOfflineGame || !session.selfAddr) return;
    const shared = stopSharedGame;
    const local = stopOfflineGame;
    const localAddr = stopOfflineAddrRef.current;
    const sharedPlayer = shared.players.some((player) => player.addr === session.selfAddr);
    const localPlayer = local.players.some((player) => player.addr === localAddr);
    const sameStructure = shared.phase === local.phase
      && shared.round === local.round
      && JSON.stringify(shared.categories) === JSON.stringify(local.categories)
      && (shared.phase !== 'active' || shared.letter === local.letter);
    if (sharedPlayer !== localPlayer || !sameStructure) return;
    if (local.phase === 'active') {
      const localAnswers = local.answers?.[localAddr]?.values;
      const sharedAnswers = shared.answers?.[session.selfAddr]?.values;
      if (localAnswers && JSON.stringify(localAnswers) !== JSON.stringify(sharedAnswers || {})) return;
    }
    setStopOfflineGame(null);
    stopOfflineAddrRef.current = '';
  }, [stopSharedGame, stopOfflineGame, session.selfAddr]);
  useEffect(() => {
    setSimonInput([]);
    if (simonGame.phase !== 'roundResult' && simonGame.phase !== 'complete') setSimonFlash(null);
    setSimonNotice('');
  }, [simonGame.matchId, simonGame.round, simonGame.phase]);
  useEffect(() => {
    // Clear the local sequence progress when the successful turn is echoed and
    // control passes to the other player, without clearing the press highlight.
    setSimonInput([]);
  }, [simonGame.activePlayer, simonGame.sequence.length]);

  useEffect(() => session.realtime.onMessage((message) => {
    if (!message || message.type !== 'simonInputPreview'
      || message.roomId !== selectedSimonRoomId
      || message.matchId !== simonGame.matchId
      || message.round !== simonGame.round
      || simonGame.phase !== 'active') return;
    const sender = String(message._from || '');
    const value = String(message.value || '');
    const index = Number(message.index);
    const items = SIMON_MODE_ITEMS[simonGame.mode] || [];
    if (!sender || sender !== simonGame.activePlayer
      || !simonGame.players.some((player) => player.addr === sender)
      || !items.includes(value) || !Number.isInteger(index)
      || index < 0 || index > (simonGame.sequence || []).length) return;
    const expected = index < simonGame.sequence.length ? simonGame.sequence[index] : '';
    const result = !expected || expected === value ? 'correct' : 'incorrect';
    const flashId = {};
    setSimonFlash({ id: flashId, color: value, result });
    window.setTimeout(() => setSimonFlash((current) => current?.id === flashId ? null : current), result === 'correct' ? 800 : 1_400);
  }), [selectedSimonRoomId, simonGame.phase, simonGame.matchId, simonGame.round,
    simonGame.activePlayer, simonGame.sequence, simonGame.mode, simonGame.players]);
  useEffect(() => {
    if (!['roundResult', 'complete'].includes(simonGame.phase)) {
      setSimonResultVisible(false);
      return undefined;
    }
    if (simonFlash) return undefined;
    setSimonResultVisible(true);
    const timer = window.setTimeout(() => setSimonResultVisible(false), 5_000);
    return () => window.clearTimeout(timer);
  }, [simonGame.phase, simonGame.matchId, simonGame.round, simonFlash]);
  useEffect(() => {
    if (!['preview', 'active', 'rollReveal'].includes(simonGame.phase)) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [simonGame.phase, simonGame.matchId, simonGame.round]);
  useEffect(() => {
    if (simonGame.phase !== 'rollReveal' || !simonGame.matchId || !simonGame.rollRevealEndsAt) return;
    const sendContinue = () => {
      if (Date.now() < simonGame.rollRevealEndsAt) return;
      try { session.send({ type: 'simonRollContinue', roomId: selectedSimonRoomId, matchId: simonGame.matchId }); }
      catch { /* Every peer retries this idempotent transition after the reveal. */ }
    };
    const timer = setTimeout(sendContinue, Math.max(0, simonGame.rollRevealEndsAt - Date.now()));
    const retry = setInterval(sendContinue, 1_300);
    return () => { clearTimeout(timer); clearInterval(retry); };
  }, [simonGame.phase, simonGame.matchId, simonGame.rollRevealEndsAt, selectedSimonRoomId]);

  useEffect(() => {
    if (simonGame.phase !== 'preview') return;
    const sendBegin = () => {
      try { session.send({ type: 'simonBegin', roomId: selectedSimonRoomId, matchId: simonGame.matchId, round: simonGame.round }); }
      catch { /* Retry if another shared update briefly occupies the send channel. */ }
    };
    const timer = setTimeout(sendBegin, Math.max(0, simonGame.previewEndsAt - Date.now()));
    const retry = setInterval(sendBegin, 1_300);
    return () => { clearTimeout(timer); clearInterval(retry); };
  }, [simonGame.phase, simonGame.matchId, simonGame.round, simonGame.previewEndsAt]);
  useEffect(() => {
    if (simonGame.phase !== 'active') return;
    const sendTimeout = () => {
      try { session.send({ type: 'simonTimeout', roomId: selectedSimonRoomId, matchId: simonGame.matchId, round: simonGame.round }); }
      catch { /* Retry while both peers observe the expired deadline. */ }
    };
    const timer = setTimeout(sendTimeout, Math.max(0, simonGame.deadline - Date.now()));
    const retry = setInterval(() => { if (Date.now() >= simonGame.deadline) sendTimeout(); }, 1_300);
    return () => { clearTimeout(timer); clearInterval(retry); };
  }, [simonGame.phase, simonGame.matchId, simonGame.round, simonGame.deadline]);
  useEffect(() => {
    if (simonGame.phase !== 'roundResult') return;
    const sequence = Number(simonGame.rulesVersion) >= 2
      ? []
      : [...simonGame.sequence, (SIMON_MODE_ITEMS[simonGame.mode] || SIMON_COLORS)[Math.floor(Math.random() * (SIMON_MODE_ITEMS[simonGame.mode] || SIMON_COLORS).length)]];
    const sendNextRound = () => {
      try { session.send({ type: 'simonNextRound', roomId: selectedSimonRoomId, matchId: simonGame.matchId, round: simonGame.round + 1, sequence }); }
      catch { /* Another peer retries this idempotent transition. */ }
    };
    // The result overlay is shown for five seconds; leave a short buffer before
    // broadcasting the next round so it cannot cover the result early.
    const start = setTimeout(sendNextRound, 5_300);
    const retry = setInterval(sendNextRound, 5_500);
    return () => { clearTimeout(start); clearInterval(retry); };
  }, [simonGame.phase, simonGame.matchId, simonGame.round, simonGame.sequence, simonGame.mode]);

  // Retry Simon actions until the shared reducer confirms them. A concrete die
  // value / sequence is generated once in the sender and reused for every retry.
  useEffect(() => {
    const pending = simonPendingAction;
    if (!pending) return undefined;
    const sameRoom = pending.roomId === selectedSimonRoomId;
    const sameMatch = pending.matchId === simonGame.matchId;
    const confirmed = pending.type === 'simonStart'
      ? sameMatch && ['rolling', 'reroll', 'choosing', 'preview', 'active', 'roundResult', 'complete'].includes(simonGame.phase)
      : pending.type === 'simonRoll'
        ? sameMatch && simonGame.phase === pending.phase && Number.isInteger(simonGame.rolls?.[session.selfAddr])
        : pending.type === 'simonChooseMode'
          ? sameMatch && simonGame.phase !== 'choosing'
          : false;
    if (confirmed || !sameRoom || (pending.type !== 'simonStart' && !sameMatch)) {
      setSimonPendingAction(null);
      return undefined;
    }
    const relevant = pending.type === 'simonStart'
      ? ['lobby', 'complete'].includes(simonGame.phase)
      : pending.type === 'simonRoll'
        ? simonGame.phase === pending.phase && ['rolling', 'reroll'].includes(simonGame.phase)
        : pending.type === 'simonChooseMode' && simonGame.phase === 'choosing';
    if (!relevant) {
      setSimonPendingAction(null);
      return undefined;
    }
    const sendPending = () => {
      try { session.send(pending.payload); }
      catch { setSimonNotice('No se pudo enviar la acción todavía; reintentando…'); }
    };
    sendPending();
    const interval = Math.max(1_400, Number(window.webxdc?.sendUpdateInterval) + 300 || 1_400);
    const retry = window.setInterval(sendPending, interval);
    return () => window.clearInterval(retry);
  }, [simonPendingAction, simonGame.phase, simonGame.matchId, simonGame.rolls, selectedSimonRoomId, session.selfAddr]);

  // Every peer may propose the first shared round; the reducer accepts only
  // one proposal for the next round, so simultaneous starts converge safely.
  useEffect(() => {
    const sharedMode = mode;
    if (isSolo || !ROOM_TRIVIA_MODES.has(sharedMode) || sharedMode === 'written') return undefined;
    const sharedGame = roomGameForMode(sharedMode);
    if (sharedGame.phase !== 'idle') return undefined;
    const round = sharedGame.round + 1;
    const proposeStart = () => {
      const current = roomGameForMode(sharedMode);
      if (current.phase !== 'idle' || current.round + 1 !== round) return;
      const payload = sharedMode === 'written'
        ? { type: 'writtenStartRound', round, questionId: pickWrittenQuestionAvoidingRecent(current.recentConceptIds, current.questionId), questionPolicy: 'avoid-recent-v1' }
        : sharedMode === 'word'
          ? { type: 'wordStartRound', round, questionId: deterministicSharedQuestionId(round, current.questionId, WORD_QUESTION_BANK.length, 101) }
          : sharedMode === 'order'
            ? { type: 'orderStartRound', round, questionId: deterministicSharedQuestionId(round, current.questionId, ORDER_QUESTION_BANK.length, 211) }
            : { type: 'startRound', round, questionId: deterministicChoiceQuestionId(round, current.questionId) };
      try { session.send(payload); } catch { /* Another peer can propose the same transition. */ }
    };
    const start = setTimeout(proposeStart, 2_000);
    return () => clearTimeout(start);
  }, [isSolo, mode, game.round, game.phase, writtenGame.round, writtenGame.phase,
    wordGame.round, wordGame.phase, orderGame.round, orderGame.phase]);

  useEffect(() => {
    if (!hasEntered || isSolo || mode !== 'written' || writtenGame.phase !== 'idle') return undefined;
    const round = writtenGame.round + 1;
    const timer = setTimeout(() => {
      const latest = writtenGameRef.current;
      if (latest.phase !== 'idle' || latest.round + 1 !== round) return;
      const questionId = pickWrittenQuestionAvoidingRecent(latest.recentConceptIds, latest.questionId);
      const name = String(readEntryName(session.selfAddr) || entryNameDraft || session.selfName || 'Jugador').trim().slice(0, 40);

      // Show a local fallback immediately; the same question id is proposed to
      // the shared log so other clients can join this round instead of cloning it.
      setWrittenFallbackActive(true);
      dispatchFallbackWritten(soloPayload({ type: 'writtenStartRound', round, questionId, questionPolicy: 'avoid-recent-v1' }));
      try {
        session.send({
          type: 'JOIN_TRIVIA',
          roomId: WRITTEN_ROOM_ID,
          userId: session.selfAddr || '',
          nombre: name,
          startRound: true,
          round,
          questionId,
          questionPolicy: 'avoid-recent-v1',
          questionPolicy: 'avoid-recent-v1',
        });
      } catch { /* The shared-send queue retries when WebXDC assigns identity. */ }
    }, 2_000);
    return () => clearTimeout(timer);
  }, [hasEntered, isSolo, mode, session.selfAddr, session.selfName, entryNameDraft,
    writtenGame.phase, writtenGame.round, writtenGame.questionId]);

  useEffect(() => {
    if (isSolo || mode !== 'written' || writtenGame.phase === 'idle') return;
    setWrittenFallbackActive(false);
  }, [isSolo, mode, writtenGame.phase, writtenGame.round]);

  useEffect(() => {
    if (isSolo || mode === 'written') return;
    setWrittenFallbackActive(false);
  }, [isSolo, mode]);

  useEffect(() => {
    if (isSolo || mode !== 'written' || fallbackWrittenGame.phase !== 'active') return undefined;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [isSolo, mode, fallbackWrittenGame.phase, fallbackWrittenGame.round]);

  useEffect(() => {
    if (isSolo || mode !== 'written' || fallbackWrittenGame.phase !== 'active') return undefined;
    const deadline = fallbackWrittenGame.deadline || fallbackWrittenGame.startedAt + ROUND_MS;
    const timer = setTimeout(() => {
      dispatchFallbackWritten(soloPayload({ type: 'writtenTimeout', roomId: WRITTEN_ROOM_ID, round: fallbackWrittenGame.round }));
    }, Math.max(0, deadline - Date.now()));
    return () => clearTimeout(timer);
  }, [isSolo, mode, fallbackWrittenGame.phase, fallbackWrittenGame.round, fallbackWrittenGame.startedAt, fallbackWrittenGame.deadline]);

  useEffect(() => {
    if (game.phase !== 'active') return;
    const timer = setTimeout(() => {
      try { session.send({ type: 'timeout', round: game.round }); } catch { /* Other peers also broadcast the deadline. */ }
    }, Math.max(0, game.startedAt + ROUND_MS - Date.now()));
    return () => clearTimeout(timer);
  }, [game.phase, game.round, game.startedAt]);

  useEffect(() => {
    if (writtenGame.phase !== 'active') return;
    const deadline = writtenGame.deadline || writtenGame.startedAt + ROUND_MS;
    const timer = setTimeout(() => {
      try { session.send({ type: 'writtenTimeout', roomId: WRITTEN_ROOM_ID, round: writtenGame.round }); } catch { /* Any client can close the expired shared round. */ }
    }, Math.max(0, deadline - Date.now()));
    return () => clearTimeout(timer);
  }, [writtenGame.phase, writtenGame.round, writtenGame.startedAt, writtenGame.deadline]);

  useEffect(() => {
    if (wordGame.phase !== 'active') return;
    const timer = setTimeout(() => {
      try { session.send({ type: 'wordTimeout', round: wordGame.round }); } catch { /* Todos los clientes proponen el cierre. */ }
    }, Math.max(0, wordGame.startedAt + ROUND_MS - Date.now()));
    return () => clearTimeout(timer);
  }, [wordGame.phase, wordGame.round, wordGame.startedAt]);

  useEffect(() => {
    if (orderGame.phase !== 'active') return;
    const timer = setTimeout(() => {
      try { session.send({ type: 'orderTimeout', round: orderGame.round }); } catch { /* Todos los clientes proponen el cierre. */ }
    }, Math.max(0, orderGame.startedAt + ROUND_MS - Date.now()));
    return () => clearTimeout(timer);
  }, [orderGame.phase, orderGame.round, orderGame.startedAt]);

  useEffect(() => {
    if (stopSharedGame.phase !== 'active') return;
    const sendTimeout = () => {
      try { session.send({ type: 'stopTimeout', roomId: selectedStopRoomId, round: stopSharedGame.round }); } catch { /* Any connected peer retries the shared deadline. */ }
    };
    const timer = setTimeout(sendTimeout, Math.max(0, stopSharedGame.deadline - Date.now()));
    const retry = setInterval(() => { if (Date.now() >= stopSharedGame.deadline) sendTimeout(); }, 1_300);
    return () => { clearTimeout(timer); clearInterval(retry); };
  }, [stopSharedGame.phase, stopSharedGame.round, stopSharedGame.deadline, selectedStopRoomId]);

  // All peers propose the same idempotent transition once every participant
  // has completed review. The reducer tallies every sheet from shared votes.
  useEffect(() => {
    if (isSolo) return;
    Object.entries(stopRoomStates || {}).forEach(([roomId, roomState]) => {
      const players = Array.isArray(roomState?.players) ? roomState.players : [];
      if (roomState?.phase !== 'review' || !players.length
        || !players.every((player) => roomState.reviewed?.[player.addr] === true)) return;
      const round = Number(roomState.round) || 0;
      try {
        session.send({
          type: 'stopAdvance', roomId, round,
          letter: stopLetterForRound(roomId, round + 1),
        });
      } catch { /* Any peer can retry the shared tally transition. */ }
    });
  }, [isSolo, stopRoomStates]);
  useEffect(() => {
    if (!isSolo || mode !== 'stop' || stopSoloGame.phase !== 'result' || stopSoloGame.round >= 5) return undefined;
    const completedAt = Number(stopSoloGame.result?.completedAt) || 0;
    if (!completedAt) return undefined;
    const timer = setTimeout(() => {
      dispatchStopSolo({
        type: 'soloStopStart',
        round: stopSoloGame.round + 1,
        letter: STOP_LETTERS[Math.floor(Math.random() * STOP_LETTERS.length)],
        _ts: Date.now(),
      });
    }, Math.max(0, completedAt + 5000 - Date.now()));
    return () => clearTimeout(timer);
  }, [isSolo, mode, stopSoloGame.phase, stopSoloGame.round, stopSoloGame.result?.completedAt]);

  useEffect(() => {
    if (isSolo) return undefined;
    const timers = [];
    Object.entries(stopRoomStates || {}).forEach(([roomId, roomState]) => {
      if (roomState?.phase !== 'result' || !roomState.result?.completedAt
        || (roomState.players || []).length < 2 || !(roomState.categories || []).length) return;
      const completedAt = Number(roomState.result.completedAt) || 0;
      const round = Number(roomState.round) || 0;
      const nextRound = round >= 5 ? 1 : round + 1;
      timers.push(window.setTimeout(() => {
        session.send({ type: 'stopStart', roomId, round: nextRound, letter: stopLetterForRound(roomId, nextRound) });
      }, Math.max(0, completedAt + STOP_NEXT_ROUND_DELAY_MS - Date.now())));
    });
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [isSolo, stopRoomStates]);

  // Multiplayer results progress even when nobody currently has that game view open.
  useEffect(() => {
    const addr = session.selfAddr;
    if (!addr) return undefined;
    const timers = [];
    Object.entries(goldPure.billiardsRooms || {}).forEach(([roomId, roomState]) => {
      const completedAt = Number(roomState?.winner?.completedAt) || 0;
      const matchId = String(roomState?.matchId || '');
      if (roomState?.phase !== 'complete' || !completedAt || !matchId
        || !(roomState.matchPlayers || []).some((player) => player.addr === addr)) return;
      timers.push(window.setTimeout(() => {
        session.send({ type: 'billiardsReturnLobby', roomId, matchId });
      }, Math.max(0, completedAt + 10_000 - Date.now())));
    });
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [goldPure.billiardsRooms, session.selfAddr]);

  useEffect(() => {
    const addr = session.selfAddr;
    if (!addr) return undefined;
    const timers = [];
    const retries = [];
    Object.entries(goldPure.dominoRooms || {}).forEach(([roomId, roomState]) => {
      const matchPlayers = roomState?.matchPlayers || [];
      const completedAt = roomState?.phase === 'complete'
        ? Number(roomState.matchWinner?.completedAt || roomState.roundResult?.completedAt) || 0
        : roomState?.phase === 'roundResult' ? Number(roomState.roundResult?.completedAt) || 0 : 0;
      const matchId = String(roomState?.matchId || '');
      if (!completedAt || !matchId || !['roundResult', 'complete'].includes(roomState?.phase)
        || !matchPlayers.some((player) => player.addr === addr)) return;
      const resultPhase = roomState.phase;
      const round = Number(roomState.round) || 0;
      const players = matchPlayers.map((player) => ({ addr: player.addr, name: player.name }));
      const transition = resultPhase === 'complete'
        ? { type: 'dominoReturnLobby', roomId, matchId }
        : {
          type: 'dominoNextRound', roomId,
          matchId: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
          players, deal: createDominoDeal(players),
        };
      const sendIfStillWaiting = () => {
        const current = goldPureRef.current?.dominoRooms?.[roomId];
        if (!current || current.phase !== resultPhase || current.matchId !== matchId
          || Number(current.round) !== round) return;
        try { session.send(transition); } catch { /* The other players also retry this idempotent transition. */ }
      };
      timers.push(window.setTimeout(() => {
        sendIfStillWaiting();
        let attempts = 0;
        const retry = window.setInterval(() => {
          if (attempts >= 2) { window.clearInterval(retry); return; }
          attempts += 1;
          sendIfStillWaiting();
        }, 4_000);
        retries.push(retry);
      }, Math.max(0, completedAt + DOMINO_RESULT_DISPLAY_MS - Date.now())));
    });
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      retries.forEach((timer) => window.clearInterval(timer));
    };
  }, [goldPure.dominoRooms, session.selfAddr]);

  useEffect(() => {
    if (!isSolo || mode !== 'stop' || stopSoloGame.phase !== 'active') return undefined;
    const timer = setTimeout(() => dispatchStopSolo({ type: 'soloStopTimeout', _ts: Date.now() }), Math.max(0, stopSoloGame.deadline - Date.now()));
    return () => clearTimeout(timer);
  }, [isSolo, mode, stopSoloGame.phase, stopSoloGame.round, stopSoloGame.deadline]);
  useEffect(() => {
    if (!stopOfflineGame || stopOfflineGame.phase !== 'active') return;
    const timeout = () => {
      const payload = { type: 'stopTimeout', round: stopOfflineGame.round, roomId: selectedStopRoomId };
      try { session.send(payload); } catch { /* Local timeout still resolves the round. */ }
      setStopOfflineGame((current) => current ? stopReducer(current, { ...payload, _from: stopOfflineAddrRef.current, _ts: Date.now() }) : current);
    };
    const timer = setTimeout(timeout, Math.max(0, stopOfflineGame.deadline - Date.now()));
    return () => clearTimeout(timer);
  }, [stopOfflineGame?.phase, stopOfflineGame?.round, stopOfflineGame?.deadline, selectedStopRoomId]);


  useEffect(() => {
    if (!isSolo || mode === 'home') return;
    const localGame = mode === 'written' ? soloWrittenGame : mode === 'word' ? soloWordGame : mode === 'order' ? soloOrderGame : soloGame;
    if (localGame.phase !== 'active') return;
    const timeoutType = mode === 'written' ? 'writtenTimeout' : mode === 'word' ? 'wordTimeout' : mode === 'order' ? 'orderTimeout' : 'timeout';
    const dispatchLocal = mode === 'written' ? dispatchSoloWritten : mode === 'word' ? dispatchSoloWord : mode === 'order' ? dispatchSoloOrder : dispatchSolo;
    const timer = setTimeout(() => dispatchLocal(soloPayload({ type: timeoutType, round: localGame.round })), Math.max(0, localGame.startedAt + ROUND_MS - Date.now()));
    return () => clearTimeout(timer);
  }, [isSolo, mode, soloGame.phase, soloGame.round, soloGame.startedAt, soloWrittenGame.phase, soloWrittenGame.round, soloWrittenGame.startedAt, soloWordGame.phase, soloWordGame.round, soloWordGame.startedAt, soloOrderGame.phase, soloOrderGame.round, soloOrderGame.startedAt]);

  useEffect(() => {
    if (!isSolo || mode === 'home') return;
    const localGame = mode === 'written' ? soloWrittenGame : mode === 'word' ? soloWordGame : mode === 'order' ? soloOrderGame : soloGame;
    if (localGame.phase !== 'resolved' && localGame.phase !== 'timeout') return;
    const timer = setTimeout(() => {
      const round = localGame.round + 1;
      if (mode === 'written') {
        dispatchSoloWritten(soloPayload({ type: 'writtenStartRound', round, questionId: pickWrittenQuestionAvoidingRecent(soloWrittenGame.recentConceptIds, soloWrittenGame.questionId), questionPolicy: 'avoid-recent-v1' }));
      } else if (mode === 'word') {
        const questionId = pickSoloQuestion(WORD_QUESTION_BANK.length, soloWordGame.questionId, wordGame.questionId);
        dispatchSoloWord(soloPayload({ type: 'wordStartRound', round, questionId }));
      } else if (mode === 'order') {
        const questionId = pickSoloQuestion(ORDER_QUESTION_BANK.length, soloOrderGame.questionId, orderGame.questionId);
        dispatchSoloOrder(soloPayload({ type: 'orderStartRound', round, questionId }));
      } else {
        dispatchSolo(soloPayload({ type: 'startRound', round, questionId: pickSoloQuestion(QUESTION_BANK.length, soloGame.questionId, game.questionId) }));
      }
    }, 5_000);
    return () => clearTimeout(timer);
  }, [isSolo, mode, game.questionId, writtenGame.questionId, wordGame.questionId, orderGame.questionId, soloGame.phase, soloGame.round, soloGame.questionId, soloWrittenGame.phase, soloWrittenGame.round, soloWrittenGame.questionId, soloWordGame.phase, soloWordGame.round, soloWordGame.questionId, soloOrderGame.phase, soloOrderGame.round, soloOrderGame.questionId]);

  useEffect(() => {
    if (!isSolo || mode === 'home') return;
    const localGame = mode === 'written' ? soloWrittenGame : mode === 'word' ? soloWordGame : mode === 'order' ? soloOrderGame : soloGame;
    if (localGame.phase !== 'active') return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [isSolo, mode, soloGame.phase, soloGame.round, soloWrittenGame.phase, soloWrittenGame.round, soloWordGame.phase, soloWordGame.round, soloOrderGame.phase, soloOrderGame.round]);

  useEffect(() => {
    const exitedActiveRound = mode === 'home' && (
      (dismissedRoomTrivia === 'written' && writtenGame.phase === 'active')
      || (dismissedRoomTrivia === 'word' && wordGame.phase === 'active')
      || (dismissedRoomTrivia === 'order' && orderGame.phase === 'active')
      || (dismissedRoomTrivia === 'choice' && game.phase === 'active')
    );
    if (exitedActiveRound || (game.phase !== 'active' && writtenGame.phase !== 'active' && wordGame.phase !== 'active' && orderGame.phase !== 'active' && !['active', 'review'].includes(stopGame.phase))) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [mode, dismissedRoomTrivia, game.phase, game.round, writtenGame.phase, writtenGame.round, wordGame.phase, wordGame.round, orderGame.phase, orderGame.round, stopGame.phase, stopGame.round]);

  const choosingEntryMode = pendingGame === 'written' || pendingGame === 'simon';
  const renderMode = choosingEntryMode ? 'home' : mode;
  const renderIsSolo = isSolo;
  const renderOfflineWritten = !renderIsSolo && renderMode === 'written' && writtenFallbackActive;
  const currentGame = renderOfflineWritten
    ? fallbackWrittenGame
    : renderIsSolo
      ? (renderMode === 'written' ? soloWrittenGame : renderMode === 'word' ? soloWordGame : renderMode === 'order' ? soloOrderGame : soloGame)
      : (renderMode === 'written' ? writtenGame : renderMode === 'word' ? wordGame : renderMode === 'order' ? orderGame : game);
  const displayNow = now + (!renderIsSolo && !renderOfflineWritten ? roomClockOffset : 0);

  useEffect(() => {
    setRoomClockOffset(0);
  }, [isSolo, mode, currentGame.round, currentGame.startedAt]);

  useEffect(() => {
    if (isSolo || !ROOM_TRIVIA_MODES.has(mode) || currentGame.phase !== 'active'
      || !session.selfAddr || currentGame.startedBy !== session.selfAddr) return undefined;
    const sendClock = () => {
      try {
        session.realtime.send({
          type: 'triviaClock', mode, round: currentGame.round,
          startedAt: currentGame.startedAt, timestamp: Date.now(),
        });
      } catch { /* Display falls back to the shared round start timestamp. */ }
    };
    sendClock();
    const timer = setInterval(sendClock, 1_000);
    return () => clearInterval(timer);
  }, [isSolo, mode, currentGame.phase, currentGame.round, currentGame.startedAt, currentGame.startedBy, session.selfAddr]);

  useEffect(() => session.realtime.onMessage((message) => {
    if (!message || message.type !== 'triviaClock' || !ROOM_TRIVIA_MODES.has(message.mode)
      || !Number.isFinite(Number(message.timestamp))) return;
    const sourceGame = roomGameForMode(message.mode);
    if (sourceGame.phase !== 'active' || sourceGame.round !== message.round
      || sourceGame.startedAt !== message.startedAt
      || (sourceGame.startedBy && sourceGame.startedBy !== message._from)) return;
    setRoomClockOffset(Number(message.timestamp) - Date.now());
  }), [game.phase, game.round, game.startedAt, game.startedBy,
    writtenGame.phase, writtenGame.round, writtenGame.startedAt, writtenGame.startedBy,
    wordGame.phase, wordGame.round, wordGame.startedAt, wordGame.startedBy,
    orderGame.phase, orderGame.round, orderGame.startedAt, orderGame.startedBy]);

  // Las rondas compartidas aceptan respuestas de cualquier cliente, incluidos quienes acaban de entrar.
  const lateJoinActive = false;
  const waitingForRoomPlayer = !renderIsSolo
    && renderMode !== 'written'
    && ROOM_TRIVIA_MODES.has(renderMode)
    && currentGame.phase === 'idle';
  useEffect(() => {
    if (!lateJoin) return;
    if (isSolo || mode !== lateJoin.mode
      || (currentGame.phase === 'idle' && currentGame.round === 0)
      || currentGame.round > lateJoin.round) setLateJoin(null);
  }, [lateJoin, isSolo, mode, currentGame.phase, currentGame.round]);


  const visibleWordGame = isSolo ? soloWordGame : wordGame;
  const visibleOrderGame = isSolo ? soloOrderGame : orderGame;
  const currentBank = renderMode === 'written' ? WRITTEN_QUESTION_BANK : renderMode === 'word' ? WORD_QUESTION_BANK : renderMode === 'order' ? ORDER_QUESTION_BANK : QUESTION_BANK;
  const question = Number.isInteger(currentGame.questionId) ? currentBank[currentGame.questionId] : null;
  const wordQuestion = Number.isInteger(visibleWordGame.questionId) ? WORD_QUESTION_BANK[visibleWordGame.questionId] : null;
  const wordElapsed = visibleWordGame.phase === 'active' ? Math.max(0, Math.min(ROUND_MS, displayNow - visibleWordGame.startedAt)) : 0;
  const wordHint = visibleWordGame.phase === 'active' && wordElapsed >= 30_000 ? Array.from(wordQuestion?.answer || '')[0] : '';
  const orderElapsed = visibleOrderGame.phase === 'active' ? Math.max(0, Math.min(ROUND_MS, displayNow - visibleOrderGame.startedAt)) : 0;
  const orderQuestion = Number.isInteger(visibleOrderGame.questionId) ? ORDER_QUESTION_BANK[visibleOrderGame.questionId] : null;
  const stopSelfAddress = session.selfAddr || localIdentity;
  const stopSoloPlayerAddr = stopSoloActive ? stopViewGame.players[0]?.addr : '';
  const stopIsPlayer = stopSoloActive
    ? !!stopSoloPlayerAddr
    : stopViewGame.players.some((player) => player.addr === stopSelfAddress || player.addr === stopOfflineAddrRef.current);
  const stopIsQueued = !stopSoloActive && (stopViewGame.turnQueue || []).some((player) => player.addr === stopSelfAddress);
  const stopSharedAnswers = stopViewGame.answers?.[stopSoloPlayerAddr || stopSelfAddress]?.values
    || stopViewGame.answers?.[stopOfflineAddrRef.current]?.values || {};
  const stopCanCall = stopViewGame.phase === 'active' && stopIsPlayer && stopViewGame.categories.length > 0
    && stopViewGame.categories.every((category) => String(stopDraft?.[category] || '').trim());
  const stopReviewSheetsSubmitted = stopViewGame.players.length > 0
    && stopViewGame.players.every((player) => stopViewGame.reviewSubmitted?.[player.addr] === true);
  const stopCanMarkReviewed = stopIsPlayer && stopViewGame.phase === 'review'
    && stopReviewSheetsSubmitted && stopPlayerReviewComplete(stopViewGame, stopSelfAddress);
  const stopMinimumPlayers = renderIsSolo ? 1 : 2;
  const stopCanStart = stopIsPlayer && stopViewGame.players.length >= stopMinimumPlayers
    && stopViewGame.categories.length > 0 && ['lobby', 'result'].includes(stopViewGame.phase);
  const stopNextRoundAt = (Number(stopViewGame.result?.completedAt) || 0) + STOP_NEXT_ROUND_DELAY_MS;
  const stopNextRoundWait = !stopSoloActive && stopViewGame.phase === 'result' && stopNextRoundAt > now;
  const stopCanStartNow = stopCanStart && !stopNextRoundWait;
  useEffect(() => {
    if (stopSoloActive || stopViewGame.phase !== 'result' || !stopViewGame.result?.completedAt) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, [stopSoloActive, stopViewGame.phase, stopViewGame.round, stopViewGame.result?.completedAt]);
  const stopRemaining = Math.max(0, (stopViewGame.phase === 'review' ? stopViewGame.reviewDeadline || stopViewGame.deadline : stopViewGame.deadline) - now);
  const nameFor = (addr, fallback) => displayNameFor(addr || localIdentity, fallback || readEntryName(localIdentity), game.profileNames, room.players);
  const avatarValueFor = (addr) => {
    const profileId = goldPure.profileByAddr?.[addr] || '';
    return game.profileAvatars?.[profileId] || game.profileAvatars?.[addr] || 'initial';
  };
  const avatarFor = (addr, fallback) => {
    const avatar = avatarValueFor(addr);
    return avatar === 'initial'
      ? Array.from(String(nameFor(addr, fallback) || '?').trim())[0]?.toLocaleUpperCase('es') || '?'
      : avatar;
  };
  const superGoldByAccount = {};
  Object.entries(goldPure.superGoldCounts || {}).forEach(([owner, count]) => {
    const account = goldPure.profileByAddr?.[owner] || owner;
    const linkedAddr = Object.keys(goldPure.profileByAddr || {}).sort(compareText)
      .find((addr) => goldPure.profileByAddr[addr] === account) || owner;
    const previous = superGoldByAccount[account] || { addr: linkedAddr, count: 0 };
    superGoldByAccount[account] = { addr: previous.addr, count: previous.count + (Number(count) || 0) };
  });
  const goldPureEntries = Object.entries(superGoldByAccount)
    .map(([account, entry]) => {
      const savedProfileName = goldPure.appProfiles?.[account]?.name || game.profileNames?.[entry.addr]?.name || 'Jugador';
      return { addr: entry.addr, name: nameFor(entry.addr, savedProfileName), count: entry.count };
    })
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.count - a.count
      || compareText(a.name, b.name)
      || compareText(a.addr, b.addr))
    .slice(0, 10);
  const economyRecipients = [...new Set([
    ...Object.keys(game.profileNames || {}),
    ...Object.keys(goldPure.economy?.wallets || {}),
  ])].filter((addr) => addr && addr !== localIdentity).map((addr) => ({
    addr,
    name: nameFor(addr, game.profileNames?.[addr]?.name || goldPure.economy?.wallets?.[addr]?.name || 'Jugador'),
  })).sort((a, b) => compareText(a.name, b.name) || compareText(a.addr, b.addr));
  const profileAddressesById = Object.entries(goldPure.profileByAddr || {}).reduce((map, [addr, profileId]) => {
    if (!map[profileId]) map[profileId] = [];
    map[profileId].push(addr);
    return map;
  }, {});
  const adminPointAddresses = new Set([
    ...Object.keys(game.profileNames || {}),
    ...Object.keys(goldPure.appRegistrations || {}),
    ...Object.keys(goldPure.profileByAddr || {}),
    ...Object.keys(goldPure.economy?.wallets || {}).flatMap((key) => profileAddressesById[key] || [key]),
    session.selfAddr || localIdentity,
  ]);
  const adminPointRecipients = [...adminPointAddresses].filter(Boolean).map((addr) => ({
    addr,
    name: nameFor(addr, goldPure.appProfiles?.[goldPure.profileByAddr?.[addr]]?.name
      || goldPure.appRegistrations?.[addr]?.name
      || goldPure.economy?.wallets?.[goldPure.profileByAddr?.[addr] || addr]?.name
      || 'Jugador'),
  })).sort((a, b) => compareText(a.name, b.name) || compareText(a.addr, b.addr));
  const adminMessageMentionMatch = String(adminProfileMessageDraft || '').match(/(?:^|\s)@([^\s@]*)$/);
  const adminMessageMentionQuery = adminMessageMentionMatch ? adminMessageMentionMatch[1].toLocaleLowerCase('es') : '';
  const adminMessageMentionSuggestions = adminMessageMentionMatch
    ? adminPointRecipients.filter((person) => person.addr !== session.selfAddr
      && String(person.name || '').toLocaleLowerCase('es').includes(adminMessageMentionQuery)).slice(0, 8)
    : [];
  const adminMessageRecipient = adminPointRecipients.find((person) => person.addr === adminProfileMessageTarget)
    || (profilePlayer ? { addr: profilePlayer.addr, name: nameFor(profilePlayer.addr, profilePlayer.name) } : null);
  const stopGlobalScores = {};
  STOP_ROOM_IDS.forEach((roomId) => {
    const roomState = stopRoomStates[roomId];
    const roomScores = Object.keys(roomState?.ranking || {}).length
      ? roomState.ranking
      : roomState?.scores || {};
    Object.entries(roomScores).forEach(([addr, score]) => {
      const points = Number(score?.points) || 0;
      if (!addr || points <= 0) return;
      const previous = stopGlobalScores[addr];
      stopGlobalScores[addr] = {
        name: String(score?.name || previous?.name || 'Jugador'),
        points: (Number(previous?.points) || 0) + points,
      };
    });
  });
  const stopTopScores = Object.entries(stopGlobalScores)
    .filter(([, score]) => Number(score?.points) > 0)
    .sort((a, b) => Number(b[1]?.points || 0) - Number(a[1]?.points || 0)
      || compareText(nameFor(a[0], a[1]?.name), nameFor(b[0], b[1]?.name))
      || compareText(a[0], b[0]));
  const pokerPointTotals = {};
  POKER_ROOM_IDS.forEach((roomId) => {
    Object.entries(goldPure.pokerRooms?.[roomId]?.scores || {}).forEach(([addr, score]) => {
      const previous = pokerPointTotals[addr] || { name: score?.name || 'Jugador', points: 0 };
      pokerPointTotals[addr] = {
        name: String(score?.name || previous.name || 'Jugador'),
        points: previous.points + (Number(score?.points) || 0),
      };
    });
  });
  const pokerPointLeaders = Object.entries(pokerPointTotals)
    .filter(([, score]) => score.points > 0)
    .map(([addr, score]) => ({ addr, name: nameFor(addr, score.name || game.profileNames?.[addr]?.name || 'Jugador'), points: score.points }))
    .sort((a, b) => b.points - a.points || compareText(a.name, b.name) || compareText(a.addr, b.addr));
  const billiardsGlobalScores = {};
  BILLIARDS_ROOM_IDS.forEach((roomId) => {
    Object.entries(goldPure.billiardsRooms?.[roomId]?.scores || {}).forEach(([addr, score]) => {
      const previous = billiardsGlobalScores[addr] || { name: score?.name || 'Jugador', points: 0 };
      billiardsGlobalScores[addr] = {
        name: String(score?.name || previous.name || 'Jugador'),
        points: previous.points + (Number(score?.points) || 0),
      };
    });
  });
  const billiardsGlobalTop = Object.entries(billiardsGlobalScores)
    .filter(([, score]) => score.points > 0)
    .map(([addr, score]) => ({ addr, name: nameFor(addr, score.name), points: score.points }))
    .sort((a, b) => b.points - a.points || compareText(a.name, b.name) || compareText(a.addr, b.addr));
  const orderHint = visibleOrderGame.phase === 'active' && orderElapsed >= 30_000 ? Array.from(orderQuestion?.answer || '')[0] : '';
  const showingResult = currentGame.phase === 'resolved' || currentGame.phase === 'timeout';
  const sharedRoundDeadline = Number(currentGame.deadline) || (currentGame.startedAt ? currentGame.startedAt + ROUND_MS : 0);
  const remaining = currentGame.phase === 'active' && sharedRoundDeadline
    ? Math.max(0, sharedRoundDeadline - displayNow)
    : -1;
  const elapsed = currentGame.phase === 'active' && remaining >= 0
    ? Math.max(0, Math.min(ROUND_MS, ROUND_MS - remaining))
    : 0;
  const revealedLetters = mode === 'written' && currentGame.phase === 'active' ? Math.min(3, 1 + Math.floor(elapsed / 20_000)) : 0;
  const progress = Math.max(0, Math.min(100, (remaining / ROUND_MS) * 100));
  const scores = rankedScores(currentGame.scores);
  const writtenTopEntries = mergeWrittenTop(savedWrittenTop, Object.entries(writtenGame.ranking || {}).map(([id, puntos]) => ({
    id,
    nombre: String(writtenGame.scores?.[id]?.name || writtenGame.weeklyScores?.[id]?.name || 'Jugador'),
    puntos: Math.max(0, Number(puntos) || 0),
  })).filter((entry) => entry.puntos > 0));
  const playerScoreAddr = session.selfAddr || (renderIsSolo ? 'solo' : localIdentity);
  const playerScore = Number(currentGame.scores?.[playerScoreAddr]?.points) || 0;
  const currentProfileColor = profilePlayer
    ? normalizeProfileColor(game.profileColors?.[goldPure.profileByAddr?.[profilePlayer.addr] || ''])
      || normalizeProfileColor(game.profileColors?.[profilePlayer.addr])
      || (profilePlayer.addr === localIdentity ? readSavedProfileColor(profilePlayer.addr) : '')
      || null
    : null;
  const currentProfileAvatar = profilePlayer ? avatarValueFor(profilePlayer.addr) : 'initial';
  const selectedProfileColor = PROFILE_COLORS.find((color) => color.value === currentProfileColor);
  const profileAccountId = profilePlayer ? goldPure.profileByAddr?.[profilePlayer.addr] || profilePlayer.addr : '';
  const profileWallet = profilePlayer
    ? goldPure.economy?.wallets?.[profileAccountId] || goldPure.economy?.wallets?.[profilePlayer.addr] || null
    : null;
  const profileInventory = profilePlayer ? {
    ...(goldPure.economy?.inventories?.[profilePlayer.addr] || {}),
    ...(goldPure.economy?.inventories?.[profileAccountId] || {}),
  } : {};
  const profileEquipped = profilePlayer ? equippedForAddress(profilePlayer.addr) : {};
  if (profilePlayer?.addr === localIdentity && liveCosmeticPreview?.apply) {
    profileEquipped[liveCosmeticPreview.apply] = liveCosmeticPreview.id;
  }
  const profileCanUseDjSound = !!profilePlayer && (isSharedAppAdministrator(goldPure, profilePlayer.addr)
    || !!goldPure.radio?.djs?.[profilePlayer.addr]);
  const profileEmojiItem = profileEquipped.emoji ? SHOP_ITEMS.find((item) => item.id === profileEquipped.emoji) : null;
  const profileBadgeOwners = [...new Set([
    profileAccountId,
    profilePlayer?.addr,
    ...(profileAddressesById[profileAccountId] || []),
  ].filter(Boolean))];
  const profileBadgeProgressPoints = profileBadgeOwners.reduce((total, owner) => (
    total + Math.max(0, Number(goldPure.badgePoints?.[owner]) || 0)
  ), 0);
  const profileSuperGoldCount = profileBadgeOwners.reduce((total, owner) => (
    total + Math.max(0, Number(goldPure.superGoldCounts?.[owner]) || 0)
  ), 0);
  const profileBadgeCounts = {
    oro: (Number(game.badgeCounts?.[profilePlayer?.addr]?.oro) || 0) + (Number(writtenGame.badgeCounts?.[profilePlayer?.addr]?.oro) || 0) + (Number(wordGame.badgeCounts?.[profilePlayer?.addr]?.oro) || 0) + (Number(orderGame.badgeCounts?.[profilePlayer?.addr]?.oro) || 0),
    plata: (Number(game.badgeCounts?.[profilePlayer?.addr]?.plata) || 0) + (Number(writtenGame.badgeCounts?.[profilePlayer?.addr]?.plata) || 0) + (Number(wordGame.badgeCounts?.[profilePlayer?.addr]?.plata) || 0) + (Number(orderGame.badgeCounts?.[profilePlayer?.addr]?.plata) || 0),
    bronce: (Number(game.badgeCounts?.[profilePlayer?.addr]?.bronce) || 0) + (Number(writtenGame.badgeCounts?.[profilePlayer?.addr]?.bronce) || 0) + (Number(wordGame.badgeCounts?.[profilePlayer?.addr]?.bronce) || 0) + (Number(orderGame.badgeCounts?.[profilePlayer?.addr]?.bronce) || 0),
  };
  profileBadgeCounts.oro += Number(simonGame.badgeCounts?.[profilePlayer?.addr]?.oro) || 0;
  profileBadgeCounts.plata += Number(simonGame.badgeCounts?.[profilePlayer?.addr]?.plata) || 0;
  profileBadgeCounts.bronce += Number(simonGame.badgeCounts?.[profilePlayer?.addr]?.bronce) || 0;
  // Poker and Domino wins add their awarded points to shared badge progress;
  // they do not grant a direct gold badge just for winning.
  const profileIsSelf = profilePlayer?.addr === localIdentity;
  const appAdminAddr = String(radioGame.identifiers?.[APP_ADMIN_RADIO_ID] || '');
  const isAdminIdentity = isSharedAppAdministrator(goldPure, session.selfAddr);
  const isAppAdmin = isAdminIdentity && !adminUserPreview;
  const profilePaypalDonationNotices = profileIsSelf && isAppAdmin
    ? (goldPure.paypalDonationNotices || []).slice().reverse()
    : [];
  const profileHasReportedPaypalDonation = (goldPure.paypalDonationNotices || []).some((notice) => notice.addr === profilePlayer?.addr);
  const profileHasDonationReward = !!profilePlayer && hasDonationReward(goldPure, profilePlayer.addr);
  const hasReportedPaypalDonation = (goldPure.paypalDonationNotices || []).some((notice) => notice.addr === (session.selfAddr || localIdentity));
  const profileAdminMessages = profilePlayer
    ? (goldPure.profileMessages || []).filter((message) => message.target === profilePlayer.addr
      && (message.from === localIdentity
        || (profileIsSelf && isSharedAppAdministrator(goldPure, message.from || '')))
      && !profileDeletedMessageIds.includes(message.id))
    : [];
  const profilePvBlocks = profilePlayer && profileIsSelf
    ? (goldPure.profilePvBlocks?.[profilePlayer.addr] || [])
    : [];
  const profilePrivateMessages = profilePlayer
    ? (goldPure.profilePrivateMessages || []).filter((message) => (profileIsSelf
      ? message.target === profilePlayer.addr
      : (message.from === localIdentity && message.target === profilePlayer.addr)
        || (message.from === profilePlayer.addr && message.target === localIdentity))
      && !profileDeletedMessageIds.includes(message.id))
    : [];
  const visibleProfilePrivateMessages = profilePrivateMessages.filter((message) => (
    !profileIsSelf || !profilePvBlocks.includes(message.from)
  ));
  const unreadAdminMessageIds = profileIsSelf
    ? profileAdminMessages.filter((message) => message.target === profilePlayer?.addr
      && message.from !== localIdentity && !profileReadMessageIds.includes(message.id)).map((message) => message.id)
    : [];
  const unreadPrivateMessageIds = profileIsSelf
    ? visibleProfilePrivateMessages.filter((message) => message.target === profilePlayer?.addr
      && message.from !== localIdentity && !profileReadMessageIds.includes(message.id)).map((message) => message.id)
    : [];
  const profilePrivateTargetBlocked = !!profilePlayer
    && (goldPure.profilePvBlocks?.[profilePlayer.addr] || []).includes(localIdentity);
  const ownProfileNameKey = String(goldPure.profileByAddr?.[localIdentity] || localIdentity);
  const profileNameTaken = profileIsSelf && !!profileNameDraft.trim() && Object.entries(game.profileNames || {}).some(([addr, profile]) => {
    const owner = String(goldPure.profileByAddr?.[addr] || addr);
    return addr !== localIdentity
      && owner !== ownProfileNameKey
      && normalizeProfileName(profile?.name) === normalizeProfileName(profileNameDraft);
  });
  const profileLikeCount = Number(game.profileLikes?.[profilePlayer?.addr]) || 0;
  const profileLikedBySelf = (game.profileLikedBy?.[profilePlayer?.addr] || []).includes(localIdentity);
  const profileColorFor = (addr) => {
    const profileId = goldPure.profileByAddr?.[addr] || '';
    return (profileId ? normalizeProfileColor(game.profileColors?.[profileId]) : '')
      || normalizeProfileColor(game.profileColors?.[addr])
      || (addr === localIdentity ? readSavedProfileColor(addr) : '');
  };
  const radioProfileColors = { ...(game.profileColors || {}) };
  Object.entries(goldPure.profileByAddr || {}).forEach(([addr, profileId]) => {
    const color = game.profileColors?.[profileId] || game.profileColors?.[addr];
    if (color) radioProfileColors[addr] = color;
  });
  const localProfileColor = profileColorFor(localIdentity);
  if (localProfileColor) radioProfileColors[localIdentity] = localProfileColor;
  const nameStyleFor = (addr) => {
    const color = profileColorFor(addr);
    const isAdminName = isSharedAppAdministrator(goldPure, addr);
    const profileAccountId = goldPure.profileByAddr?.[addr] || '';
    const previewItem = addr === localIdentity && cosmeticPreview && cosmeticPreview.expiresAt > Date.now()
      ? SHOP_ITEMS.find((item) => item.id === cosmeticPreview.itemId) || null
      : null;
    const equipped = equippedForAddress(addr);
    if (previewItem?.apply) equipped[previewItem.apply] = previewItem.id;
    const styles = color ? { color } : {};
    if (isAdminName) styles['--profile-admin-mark'] = '"+"';
    if (equipped.nick) {
      styles['--profile-nick-effect'] = equipped.nick;
      styles.display = 'inline-block';
    }
    switch (equipped.nick) {
      case 'nick-vip': Object.assign(styles, { backgroundImage: 'linear-gradient(90deg,#ffd700,#fff,#ff00ff,#00ffff,#ffd700)', backgroundSize: '300% 100%', backgroundClip: 'text', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', fontWeight: 900, animation: 'shop-vip-gradient 1.5s linear infinite' }); break;
      case 'nick-arcoiris': Object.assign(styles, { backgroundImage: 'linear-gradient(90deg,#f33,#ff9900,#ffee00,#0f0,#00ccff,#f0f)', backgroundClip: 'text', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', fontWeight: 900, animation: 'shop-hue 2s linear infinite' }); break;
      case 'nick-arcoiris-vivo': Object.assign(styles, { backgroundImage: 'linear-gradient(90deg,#f00,#ff9900,#ffee00,#0f0,#0ff,#f0f,#f00)', backgroundSize: '300% 100%', backgroundClip: 'text', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', fontWeight: 900, animation: 'shop-vip-gradient 1.5s linear infinite' }); break;
      case 'nick-fuego': Object.assign(styles, { color: '#ff7b22', fontWeight: 900, textShadow: '0 0 8px #f00,0 0 16px #ff9900,0 0 24px #ffe600', animation: 'shop-shake .3s infinite' }); break;
      case 'nick-neon': Object.assign(styles, { color: '#69faff', fontWeight: 900, textShadow: '0 0 6px #0ff,0 0 16px #0ff,0 0 26px #f0f' }); break;
      case 'nick-oro': Object.assign(styles, { backgroundImage: 'linear-gradient(180deg,#fff8a0,#ffd700,#b8860b)', backgroundClip: 'text', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', fontWeight: 900 }); break;
      case 'nick-hielo': Object.assign(styles, { color: '#aefcff', fontWeight: 900, textShadow: '0 0 10px #00ccff,0 0 20px #fff' }); break;
      case 'nick-ola': Object.assign(styles, { display: 'inline-block', fontWeight: 900, animation: 'shop-wave 1.2s ease-in-out infinite' }); break;
      case 'nick-glitch': Object.assign(styles, { color: '#fff', fontWeight: 900, textShadow: '2px 0 #f0f,-2px 0 #0ff', animation: 'shop-shake .4s infinite' }); break;
      case 'nick-bounce': Object.assign(styles, { fontWeight: 900, animation: 'shop-bounce .8s ease-in-out infinite' }); break;
      case 'nick-brillante': Object.assign(styles, { display: 'inline-block', color: '#fff4b8', fontWeight: 950, textShadow: '0 0 4px #fff, 0 0 12px #ffd166, 0 0 20px #ff9f1c', animation: 'shop-bright 1.5s ease-in-out infinite' }); break;
      case 'nick-corazones': Object.assign(styles, { display: 'inline-block', color: '#ff83bd', fontWeight: 950, textShadow: '0 0 7px #ff5ba8', '--profile-cosmetic-emoji': '"💖"', '--profile-cosmetic-animation': 'shop-heart-rise 1.6s ease-in-out infinite' }); break;
      case 'nick-corona-chiquita': Object.assign(styles, { display: 'inline-block', color: '#ffd166', fontWeight: 950, '--profile-cosmetic-emoji': '"👑"', '--profile-cosmetic-animation': 'shop-crown-bob 1.8s ease-in-out infinite' }); break;
      case 'nick-gigante': Object.assign(styles, { display: 'inline-block', fontSize: '1.18em', fontWeight: 950, textShadow: '0 0 9px #ffd166', animation: 'shop-name-arrive .75s cubic-bezier(.2,.8,.2,1) both' }); break;
      case 'nick-neon-rosa': Object.assign(styles, { color: '#ff91ed', fontWeight: 950, textShadow: '0 0 4px #fff, 0 0 10px #ff38c7, 0 0 20px #a64dff', animation: 'shop-neon-pulse 1.4s ease-in-out infinite' }); break;
      case 'nick-burbuja': Object.assign(styles, { display: 'inline-block', color: '#8ff2ff', fontWeight: 900, textShadow: '0 0 5px #fff, 0 0 12px #4dd9e8', animation: 'shop-bubble 2s ease-in-out infinite' }); break;
      case 'nick-galaxia': Object.assign(styles, { display: 'inline-block', backgroundImage: 'linear-gradient(90deg,#b99cff,#fff,#6ee7ff,#e9a6ff)', backgroundSize: '250% 100%', backgroundClip: 'text', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', fontWeight: 950, animation: 'shop-vip-gradient 2.4s linear infinite' }); break;
      case 'nick-hielo-polar': Object.assign(styles, { display: 'inline-block', color: '#d8fbff', fontWeight: 950, textShadow: '0 0 4px #fff, 0 0 11px #6ee7ff, 0 0 20px #539cff', animation: 'shop-ice 1.8s ease-in-out infinite' }); break;
      case 'nick-slime': Object.assign(styles, { display: 'inline-block', color: '#9dff62', fontWeight: 950, textShadow: '0 0 5px #d8ffb0, 0 0 14px #43d65c', animation: 'shop-slime 1.8s ease-in-out infinite' }); break;
      case 'nick-retro-pixel': Object.assign(styles, { display: 'inline-block', color: '#ffe66d', fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace', fontWeight: 950, letterSpacing: '.04em', textShadow: '2px 0 #ef476f, -2px 0 #06d6a0, 0 2px #3855c7' }); break;
      case 'nick-dorado': Object.assign(styles, { display: 'inline-block', backgroundImage: 'linear-gradient(180deg,#fff6b0,#ffd166 45%,#b77900)', backgroundClip: 'text', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', fontWeight: 950, animation: 'shop-gold-glint 2.2s ease-in-out infinite' }); break;
      case 'nick-fantasma': Object.assign(styles, { display: 'inline-block', color: '#e4eeff', fontWeight: 850, opacity: .88, textShadow: '0 0 6px #fff, 0 0 16px #b9d7ff', animation: 'shop-ghost 2.6s ease-in-out infinite' }); break;
      default: break;
    }
    const modernNickEffects = {
      'v2-nick-fuego': { color: '#ff9a00', textShadow: '0 0 5px #ff6d00, 0 0 15px #ff3d00, 0 0 25px #ff0000', animation: 'fuegoLate .6s ease-in-out infinite alternate' },
      'v2-nick-neon-rosa': { color: '#fff', textShadow: '0 0 5px #ff2d95, 0 0 15px #ff2d95, 0 0 30px #ff2d95', animation: 'neonParpadea 1.8s infinite' },
      'v2-nick-arcoiris': { backgroundImage: 'linear-gradient(90deg,#ff0000,#ff9a00,#ffee00,#00e676,#00b0ff,#d500f9,#ff0000)', backgroundSize: '300% 100%', backgroundClip: 'text', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', fontWeight: 950, animation: 'rainbow 1s linear infinite' },
      'v2-nick-corazones': { color: '#ff83bd', textShadow: '0 0 7px #ff5ba8' },
      'v2-nick-hielo': { color: '#b3e5fc', textShadow: '0 0 10px #00b0ff, 0 0 20px #fff', animation: 'hieloCae 2s linear infinite' },
      'v2-nick-corona-chiquita': { color: '#ffd700', textShadow: '0 0 15px #ffb300' },
      'v2-nick-galaxia': { color: '#e040fb', textShadow: '0 0 10px #7c4dff, 0 0 20px #00b0ff', animation: 'galaxiaBrilla 1.5s ease-in-out infinite alternate' },
      'v2-nick-diamante': { backgroundImage: 'linear-gradient(90deg,#fff,#a5f3fc,#fff)', backgroundSize: '200% 100%', backgroundClip: 'text', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', fontWeight: 950, animation: 'diamanteBrilla 1.5s linear infinite', filter: 'drop-shadow(0 0 10px #a5f3fc)' },
      'v2-nick-gigante': { display: 'inline-block', fontSize: '1.18em', fontWeight: 950, textShadow: '0 0 9px #ffd166', animation: 'shop-name-arrive .75s cubic-bezier(.2,.8,.2,1) both' },
    };
    if (modernNickEffects[equipped.nick]) Object.assign(styles, modernNickEffects[equipped.nick]);
    const donorRewardRecord = goldPure.donationRewards?.[profileAccountId] || goldPure.donationRewards?.[addr];
    const donorEffect = donorRewardRecord?.itemId
      ? PREMIOS_DONANTES.find((effect) => effect.id === donorRewardRecord.itemId || effect.clase === donorRewardRecord.itemId)
      : null;
    if (donorEffect && previewItem?.storeCategory !== 'nick') {
      styles['--profile-nick-effect'] = donorEffect.clase;
      styles.display = 'inline-block';
      if (donorEffect.clase === 'nick-arcoiris-vivo') Object.assign(styles, {
        backgroundImage: 'linear-gradient(90deg,#ff0000,#ff9a00,#ffee00,#00e676,#00b0ff,#d500f9,#ff0000)',
        backgroundSize: '300% 100%', backgroundClip: 'text', WebkitBackgroundClip: 'text',
        WebkitTextFillColor: 'transparent', fontWeight: 950, animation: 'arcoirisVivo 2s linear infinite',
        filter: 'drop-shadow(0 0 8px rgba(255,0,150,.7))',
      });
      if (donorEffect.clase === 'nick-corona-vip') Object.assign(styles, {
        color: '#ffd700', fontWeight: 950, textShadow: '0 0 15px #ffb300',
      });
      if (donorEffect.clase === 'nick-diamante') Object.assign(styles, {
        backgroundImage: 'linear-gradient(90deg,#fff,#a5f3fc,#fff)', backgroundSize: '200% 100%',
        backgroundClip: 'text', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent',
        fontWeight: 950, animation: 'diamanteBrilla 1.5s linear infinite', filter: 'drop-shadow(0 0 10px #a5f3fc)',
      });
      if (donorEffect.clase === 'nick-fuego') Object.assign(styles, {
        color: '#ff9a00', fontWeight: 950, textShadow: '0 0 5px #ff6d00,0 0 15px #ff3d00,0 0 25px #f00',
        animation: 'fuegoLate .6s ease-in-out infinite alternate',
      });
    }
    const emojiItem = equipped.emoji ? SHOP_ITEMS.find((item) => item.id === equipped.emoji) : null;
    if (emojiItem) {
      styles['--profile-cosmetic-emoji'] = JSON.stringify(emojiItem.emoji);
      styles['--profile-cosmetic-animation'] = `shop-emoji-${emojiItem.emojiEffect || 'glow'} 1s ease-in-out infinite`;
      styles['--profile-cosmetic-color'] = styles.color || color || 'currentColor';
    }
    // Restore the administrator's animated rainbow nickname; this role effect
    // is independent of the donation reward and of the store catalog.
    if (hasDonationReward(goldPure, addr) && !donorEffect
      && previewItem?.storeCategory !== 'nick') Object.assign(styles, {
      '--profile-nick-effect': 'nick-arcoiris-vivo',
      display: 'inline-block',
      backgroundImage: 'linear-gradient(90deg,#ff3030,#ff9900,#ffee00,#20e36b,#00ccff,#cc55ff,#ff3030)',
      backgroundSize: '300% 100%',
      backgroundClip: 'text',
      WebkitBackgroundClip: 'text',
      WebkitTextFillColor: 'transparent',
      fontWeight: 950,
      animation: 'arcoirisVivo 2s linear infinite',
      filter: 'drop-shadow(0 0 8px rgba(255,0,150,.7))',
    });
    return styles;
  };
  const profileTitleStyle = profilePlayer ? nameStyleFor(profilePlayer.addr) : {};
  const profileTitleColor = profilePlayer ? profileColorFor(profilePlayer.addr) : '';
  const profileTitleColorLocked = !!profileTitleColor && !profileTitleStyle['--profile-nick-effect'];
  const simonIsParticipant = simonGame.players.some((player) => player.addr === session.selfAddr);
  const salaSimonGlobal = simonGame.salaSimonGlobal || { jugadores: [], cola: [] };
  const simonQueue = salaSimonGlobal.cola || [];
  const simonSelfQueued = simonQueue.some((player) => player.addr === session.selfAddr);
  const simonSelfCooldown = Number(simonGame.cooldowns?.[session.selfAddr]) || 0;
  const simonCoolingDown = simonSelfCooldown > now;
  const simonCanQueue = !!session.selfAddr && !simonSelfQueued && !simonCoolingDown
    && !(['rolling', 'reroll', 'rollReveal', 'choosing', 'preview', 'active', 'roundResult'].includes(simonGame.phase) && simonIsParticipant);
  const simonCanStart = ['lobby', 'complete'].includes(simonGame.phase)
    && simonQueue.length >= 2 && simonQueue.slice(0, 2).some((player) => player.addr === session.selfAddr);
  const simonSelfRolled = Number.isInteger(simonGame.rolls?.[session.selfAddr]);
  const simonRollWinner = simonGame.phase === 'choosing' && simonGame.players.length === 2
    ? Number(simonGame.rolls?.[simonGame.players[0].addr]) > Number(simonGame.rolls?.[simonGame.players[1].addr])
      ? simonGame.players[0].addr : simonGame.players[1].addr
    : null;
  const simonCanRoll = ['rolling', 'reroll'].includes(simonGame.phase) && simonIsParticipant && !simonSelfRolled;
  const simonCanChooseMode = simonGame.phase === 'choosing' && simonRollWinner === session.selfAddr;
  const simonPointTotals = {};
  SIMON_ROOM_IDS.forEach((roomId) => {
    const roomState = goldPure.simonRooms?.[roomId] || simonRoomStates[roomId];
    Object.entries(roomState?.scores || {}).forEach(([addr, score]) => {
      const previous = simonPointTotals[addr] || { points: 0, name: score?.name || 'Jugador' };
      simonPointTotals[addr] = {
        points: previous.points + (Number(score?.points) || 0),
        name: score?.name || previous.name,
      };
    });
  });
  const simonPointLeaders = Object.entries(simonPointTotals)
    .filter(([, totals]) => totals.points > 0)
    .sort((a, b) => b[1].points - a[1].points
      || compareText(nameFor(a[0], a[1].name), nameFor(b[0], b[1].name))
      || compareText(a[0], b[0]));
  const simonCanAnswer = simonGame.phase === 'active' && simonGame.activePlayer === session.selfAddr;
  const simonRemaining = Math.max(0, (simonGame.deadline || 0) - now);
  const simonPreviewStepMs = Number(simonGame.rulesVersion) >= 2 ? SIMON_CHAIN_PREVIEW_STEP_MS : SIMON_PREVIEW_STEP_MS;
  const simonPreviewIndex = simonGame.phase === 'preview'
    ? Math.min(simonGame.sequence.length - 1, Math.floor(Math.max(0, now - simonGame.previewEndsAt + simonGame.sequence.length * simonPreviewStepMs) / simonPreviewStepMs))
    : -1;

  useEffect(() => {
    if (!simonSelfCooldown || simonSelfCooldown <= Date.now()) return;
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, [simonSelfCooldown]);

  useEffect(() => {
    const gift = goldPure.economy?.roomGift;
    if (!gift?.id) return undefined;
    const age = Date.now() - Number(gift.at || 0);
    // A gift in the replayed log is old history, not a new live celebration.
    if (age < 0 || age > 10_000) return undefined;
    setRoomGiftPresentation(gift);
    const timer = window.setTimeout(() => {
      setRoomGiftPresentation((current) => current?.id === gift.id ? null : current);
    }, Math.max(0, 5_000 - age));
    return () => window.clearTimeout(timer);
  }, [goldPure.economy?.roomGift?.id]);

  useEffect(() => {
    const gift = [...economyGiftEvents].reverse().find((event) => (
      event.target === localIdentity && event.from !== localIdentity && ['points', 'object'].includes(event.kind)
    ));
    if (!gift || seenEconomyGiftRef.current === gift.id) return undefined;
    seenEconomyGiftRef.current = gift.id;
    const age = Date.now() - Number(gift.at || 0);
    if (age < 0 || age > 15_000) return undefined;
    setEconomyNoticeToast({ ...gift, noticeType: 'gift' });
    const timer = window.setTimeout(() => setEconomyNoticeToast((current) => current?.id === gift.id ? null : current), 12_000);
    return () => window.clearTimeout(timer);
  }, [economyGiftEvents, localIdentity]);

  useEffect(() => {
    const thanks = [...economyGiftThanks].reverse().find((entry) => entry.target === localIdentity && entry.from !== localIdentity);
    if (!thanks || seenEconomyThanksRef.current === thanks.id) return undefined;
    seenEconomyThanksRef.current = thanks.id;
    const age = Date.now() - Number(thanks.at || 0);
    if (age < 0 || age > 15_000) return undefined;
    setEconomyNoticeToast({ ...thanks, noticeType: 'thanks' });
    const timer = window.setTimeout(() => setEconomyNoticeToast((current) => current?.id === thanks.id ? null : current), 9_000);
    return () => window.clearTimeout(timer);
  }, [economyGiftThanks, localIdentity]);

  useEffect(() => {
    const addr = session.selfAddr || localIdentity;
    setProfileReadMessageIds(readProfileReadMessages(addr));
    setProfileDeletedMessageIds(readProfileDeletedMessages(addr));
  }, [session.selfAddr, localIdentity]);

  useEffect(() => {
    if (!profilePlayer) return;
    setProfileNameDraft(game.profileNames?.[profilePlayer.addr]?.name || readSavedProfileName(profilePlayer.addr) || (profilePlayer.addr === session.selfAddr ? session.selfName || '' : ''));
    setProfileNotice('');
    setProfileAdminMessageCopyNotice('');
    setProfileLikeNotice('');
    setProfileRadioIdOpen(false);
    setProfileRadioIdNotice('');
    setAdminProfileMessageOpen(false);
    setAdminProfileMessageDraft('');
    setAdminProfileMessageNotice('');
    setAdminProfileMessageTarget(profilePlayer.addr);
    setProfilePvDraft('');
    setProfilePvNotice('');
    setPendingProfileName('');
    setAdminNickSecretDraft('');
    setAdminNickSecretOpen(false);
    setPendingProfileLike('');
    setProfileColorsOpen(false);
    setProfilePinDraft('');
    setProfilePinNotice('');
    setProfilePinConfigured(false);
    setProfilePinUnlocked(true);
  }, [profilePlayer?.addr]);

  useEffect(() => {
    if (!profilePlayer || profilePlayer.addr !== session.selfAddr || (profilePinConfigured && !profilePinUnlocked)) return undefined;
    const timer = window.setTimeout(() => profileNameInputRef.current?.focus(), 60);
    return () => clearTimeout(timer);
  }, [profilePlayer?.addr, session.selfAddr, profilePinConfigured, profilePinUnlocked]);

  useEffect(() => {
    if (profileNotice !== 'Guardado, entrando...') return undefined;
    const timer = window.setTimeout(() => setProfileNotice(''), 2_500);
    return () => clearTimeout(timer);
  }, [profileNotice]);

  useEffect(() => {
    if (!pendingProfileName) return;
    const result = game.profileNameChecks?.[session.selfAddr];
    if (!result || result.requestId !== pendingProfileName) return;
    setProfileNotice(result.available ? 'Nombre guardado.' : 'Nombre no disponible. Agrega una letra o un número para diferenciarlo.');
    setPendingProfileName('');
  }, [pendingProfileName, game.profileNameChecks, session.selfAddr]);
  useEffect(() => {
    if (!pendingProfileName) return undefined;
    const timer = setTimeout(() => {
      setProfileNotice(profileNameTaken
        ? 'Nombre no disponible. Agrega una letra o un número para diferenciarlo.'
        : 'La sala todavía no respondió. Esto no significa que el nombre esté ocupado; vuelve a guardar en un momento.');
      setPendingProfileName('');
    }, 10_000);
    return () => clearTimeout(timer);
  }, [pendingProfileName, profileNameTaken]);

  useEffect(() => {
    const requestId = profileCredentialRequestRef.current;
    const check = session.selfAddr ? goldPure.appProfileChecks?.[session.selfAddr] : null;
    if (!requestId || !check || check.requestId !== requestId) return;
    profileCredentialRequestRef.current = '';
    setProfileCredentialNotice(check.available ? 'Clave de entrada actualizada.' : check.reason || 'La clave actual no coincide.');
  }, [goldPure.appProfileChecks, session.selfAddr]);

  useEffect(() => {
    const requestId = profileCredentialRequestRef.current;
    const check = session.selfAddr ? goldPure.appProfileChecks?.[session.selfAddr] : null;
    if (!requestId || !check || check.requestId !== requestId) return;
    profileCredentialRequestRef.current = '';
    setProfileCredentialNotice(check.available ? 'Clave de entrada actualizada.' : check.reason || 'La clave actual no coincide.');
  }, [goldPure.appProfileChecks, session.selfAddr]);

  const answerFeed = (Array.isArray(currentGame.guesses) ? currentGame.guesses : []).map((guess) => ({ ...guess, mode: renderMode }));
  const knownGuessIds = new Set(answerFeed.map((guess) => guess.id));
  if (!isSolo) liveGuesses.forEach((guess) => {
    if (guess.mode === mode && guess.round === currentGame.round && !knownGuessIds.has(guess.id)) answerFeed.push(guess);
  });
  useEffect(() => {
    const lane = answerStreamRef.current;
    if (!lane) return;
    const frame = requestAnimationFrame(() => {
      lane.scrollTo({ top: lane.scrollHeight, behavior: 'smooth' });
    });
    return () => cancelAnimationFrame(frame);
  }, [renderMode, currentGame.round, answerFeed.length]);

  useEffect(() => {
    const list = lobbyChatListRef.current;
    if (!lobbyChatOpen || !list) return undefined;
    const frame = requestAnimationFrame(() => {
      list.scrollTop = list.scrollHeight;
    });
    return () => cancelAnimationFrame(frame);
  }, [lobbyChatOpen, goldPure.lobbyChatMessages?.length]);

  useEffect(() => {
    const messages = Array.isArray(goldPure.radio?.messages) ? goldPure.radio.messages : [];
    const selfAddr = String(session.selfAddr || '');
    if (!selfAddr) return;
    const seen = seenRadioMentionMessagesRef.current;
    if (!radioMentionHistoryInitializedRef.current) {
      messages.forEach((message) => { if (message?.id) seen.add(message.id); });
      radioMentionHistoryInitializedRef.current = true;
      return;
    }
    const currentTime = Date.now();
    messages.forEach((message) => {
      if (!message?.id || seen.has(message.id)) return;
      seen.add(message.id);
      const targets = Array.isArray(message.mentions) ? message.mentions : [];
      if (message.addr === selfAddr || !targets.includes(selfAddr)) return;
      const age = currentTime - (Number(message.at) || 0);
      // Replayed chat is old history, not a new notification.
      if (age < 0 || age > 8_000) return;
      const noticeId = String(message.mentionNoticeId || message.id);
      setRadioMentionNotification({
        id: noticeId,
        senderName: String(message.name || 'Un jugador').slice(0, 40),
        text: String(message.text || '').slice(0, 140),
      });
      if (radioMentionTimerRef.current) window.clearTimeout(radioMentionTimerRef.current);
      radioMentionTimerRef.current = window.setTimeout(() => {
        setRadioMentionNotification((current) => current?.id === noticeId ? null : current);
      }, Math.max(1_000, 8_000 - age));
    });
    if (seen.size > 500) {
      const recent = messages.slice(-200).map((message) => message.id).filter(Boolean);
      seen.clear();
      recent.forEach((id) => seen.add(id));
    }
  }, [goldPure.radio?.messages, session.selfAddr]);

  useEffect(() => {
    const messages = Array.isArray(goldPure.lobbyChatMessages) ? goldPure.lobbyChatMessages : [];
    const seen = seenLobbyStickerSoundsRef.current;
    if (!lobbyStickerSoundsInitializedRef.current) {
      messages.forEach((message) => seen.add(message.id));
      lobbyStickerSoundsInitializedRef.current = true;
      return;
    }
    const nowAt = Date.now();
    messages.forEach((message) => {
      if (!message?.id || seen.has(message.id)) return;
      seen.add(message.id);
      const age = nowAt - (Number(message.at) || 0);
      if (!message.stickerId || message.addr === localIdentity || age < 0 || age > 8_000) return;
      playCosmeticSound(message.soundId || 'v2-sonido-beso');
    });
    if (seen.size > 300) {
      const recent = messages.slice(-120).map((message) => message.id);
      seen.clear();
      recent.forEach((id) => seen.add(id));
    }
  }, [goldPure.lobbyChatMessages, localIdentity]);

  useEffect(() => {
    const pushBackGuard = () => {
      try {
        const currentState = window.history.state && typeof window.history.state === 'object'
          ? window.history.state
          : {};
        window.history.pushState({ ...currentState, w2gBuilderBackGuard: true }, '', window.location.href);
        backGuardDepthRef.current += 1;
      } catch { /* The in-app controls remain usable if history is unavailable. */ }
    };
    const handlePopState = () => {
      if (backGuardDepthRef.current > 0) backGuardDepthRef.current -= 1;
      if (backNavigationAllowedRef.current) return;
      if (modeRef.current !== 'home') {
        // First return from a game to the waiting room. A second back action
        // there opens the in-app confirmation before leaving the app.
        leaveRoomBeforeNavigationRef.current?.();
        setDismissedRoomTrivia(modeRef.current);
        setPendingRoomMode('');
        setPendingGame('');
        setLateJoin(null);
        setMode('home');
        pushBackGuard();
        return;
      }
      setExitConfirmOpen(true);
      pushBackGuard();
    };
    // Several same-document sentinels protect against mobile back gestures and
    // hosts that consume more than one history entry for a single back action.
    for (let index = 0; index < 4; index++) pushBackGuard();
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const answerStream = html`
    <div class="answer-stream" aria-label="Respuestas enviadas en esta ronda">
      <span class="answer-stream-label">CHAT</span>
      ${answerFeed.length ? html`
        <div class="answer-stream-window" ref=${answerStreamRef}>
          <div class="answer-stream-track">
            ${answerFeed.map((guess) => html`
              <span class=${`answer-chip ${guess.correct ? 'answer-chip-correct' : ''}`} key=${guess.id}>
                <button type="button" class="answer-chip-name profile-link" style=${nameStyleFor(guess.by || guess.addr)} title=${`Ver perfil de ${nameFor(guess.by || guess.addr, guess.name)}`} onClick=${() => setProfilePlayer({ addr: guess.by || guess.addr, name: nameFor(guess.by || guess.addr, guess.name) })}>${nameFor(guess.by || guess.addr, guess.name)}</button>
                <span class="answer-chip-text">${guess.answer}</span>
              </span>
            `)}
          </div>
        </div>
      ` : html`<span class="answer-stream-empty">Aún no hay respuestas</span>`}
    </div>
  `;

  function openAdminPanel() {
    setAdminAccessNotice('');
    if (isAppAdmin) {
      setAdminPanelOpen(true);
      return;
    }
    setAdminAccessNameDraft(OFFICIAL_ADMIN_NICK);
    const rememberedAdminCredential = readRememberedEntryCredential();
    setAdminAccessProfileKeyDraft(rememberedAdminCredential
      && normalizeProfileName(rememberedAdminCredential.name) === normalizeProfileName(OFFICIAL_ADMIN_NICK)
      ? rememberedAdminCredential.key : '');
    setAdminAccessKeyDraft('');
    setAdminAccessKeyConfirmDraft('');
    setAdminAccessOpen(true);
  }

  function openAdminAccessFromEntry() {
    setAdminAccessNotice('');
    setAdminAccessNameDraft(OFFICIAL_ADMIN_NICK);
    const rememberedAdminCredential = readRememberedEntryCredential();
    const rememberedKey = rememberedAdminCredential
      && normalizeProfileName(rememberedAdminCredential.name) === normalizeProfileName(OFFICIAL_ADMIN_NICK)
      ? rememberedAdminCredential.key : '';
    setAdminAccessProfileKeyDraft(rememberedKey || String(entryKeyDraft || ''));
    setAdminAccessKeyDraft('');
    setAdminAccessKeyConfirmDraft('');
    setAdminAccessOpen(true);
  }

  function previewCosmeticForThirtySeconds(itemId) {
    const item = SHOP_ITEMS.find((entry) => entry.id === itemId && ['nick', 'frame', 'background'].includes(entry.apply));
    if (!item) return;
    const token = `${Date.now()}:${Math.random()}`;
    setCosmeticPreview({ itemId: item.id, token, expiresAt: Date.now() + 30_000 });
    setEconomyNotice(`${item.name}: vista temporal aplicada durante 30 segundos. No se guardó ni se compró.`);
    window.setTimeout(() => setCosmeticPreview((current) => current?.token === token ? null : current), 30_000);
  }

  async function recoverOfficialAdminProfile(event) {
    if (event) event.preventDefault();
    const addr = String(session.selfAddr || '');
    const secret = String(adminRecoverySecretDraft || '');
    const nextKey = String(adminRecoveryNewKeyDraft || '');
    const confirmation = String(adminRecoveryConfirmDraft || '');
    const profileId = accountIdFromName(OFFICIAL_ADMIN_NICK);
    const attempts = goldPure.adminLoginAttempts?.[addr] || {};
    const lockedUntil = Number(attempts.lockedUntil) || 0;
    if (!addr) { setAdminRecoveryNotice('Espera a que la sala asigne tu identidad.'); return; }
    if (!officialAdminCanRecover || !goldPure.adminCredential) { setAdminRecoveryNotice('La recuperación solo está disponible para P@nd@S y requiere que ya exista una credencial segura de admin.'); return; }
    if (lockedUntil > Date.now()) { setAdminRecoveryNotice(`Acceso bloqueado. Vuelve a intentarlo en ${formatTime(lockedUntil - Date.now())}.`); return; }
    if (!validAdminSecret(secret)) { setAdminRecoveryNotice(`La clave secreta debe tener entre ${ADMIN_SECRET_MIN_LENGTH} y ${ADMIN_SECRET_MAX_LENGTH} caracteres.`); return; }
    if (!claveValida(nextKey)) { setAdminRecoveryNotice('La nueva clave de entrada debe tener 8 caracteres: letras, números, - o _.'); return; }
    if (nextKey !== confirmation) { setAdminRecoveryNotice('Las claves nuevas no coinciden.'); return; }
    let privateKey;
    try {
      privateKey = await unlockAdminCredential(goldPure.adminCredential, secret);
      const pinHash = await hashPlayerCredential(nextKey, OFFICIAL_ADMIN_NICK);
      const requestId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      const nonce = bytesToBase64(randomBytes(24));
      const signature = await signAdminAuth(privateKey, 'adminProfileCredentialReset', addr, nonce);
      ADMIN_UNLOCKED_KEYS.set(addr, privateKey);
      adminRecoveryRequestRef.current = requestId;
      entryProfileRequestRef.current = requestId;
      session.send({ type: 'adminProfileCredentialReset', profileId, pinHash, pinDigits: 8, pinVersion: 3, requestId, nonce, signature });
      setAdminRecoverySecretDraft('');
      setAdminRecoveryNewKeyDraft('');
      setAdminRecoveryConfirmDraft('');
      setAdminRecoveryNotice('Verificando la clave secreta y recuperando el perfil…');
    } catch {
      try { session.send({ type: 'adminRecoveryFailed', profileId }); } catch { /* El mensaje de error sigue visible en esta pantalla. */ }
      const failures = Math.min(ADMIN_MAX_ATTEMPTS, (Number(attempts.failures) || 0) + 1);
      setAdminRecoverySecretDraft('');
      setAdminRecoveryNewKeyDraft('');
      setAdminRecoveryConfirmDraft('');
      setAdminRecoveryNotice(failures >= ADMIN_MAX_ATTEMPTS
        ? 'Clave secreta incorrecta. Se bloquearon los intentos durante 10 minutos.'
        : `No se pudo verificar la clave secreta. Intento ${failures} de ${ADMIN_MAX_ATTEMPTS}.`);
    }
  }

  async function authenticateAdminAccess(addr, secret) {
    const shared = goldPureRef.current || goldPure;
    if (!addr || !isOfficialAdminAccount(shared, addr)) {
      setAdminAccessNotice('Solo el perfil verificado P@nd@S puede ser administrador.');
      return;
    }
    const failedAttempts = shared.adminLoginAttempts?.[addr] || {};
    const lockedUntil = Number(failedAttempts.lockedUntil) || 0;
    if (lockedUntil > Date.now()) {
      setAdminAccessNotice(`Acceso bloqueado por intentos fallidos. Vuelve a intentarlo en ${formatTime(lockedUntil - Date.now())}.`);
      return;
    }
    if (!validAdminSecret(secret)) {
      setAdminAccessNotice(`La clave secreta debe tener entre ${ADMIN_SECRET_MIN_LENGTH} y ${ADMIN_SECRET_MAX_LENGTH} caracteres, sin espacios al inicio o al final.`);
      return;
    }
    const hasCredential = !!shared.adminCredential;
    try {
      let privateKey;
      let update;
      if (!hasCredential) {
        if (secret !== String(adminAccessKeyConfirmDraft || '')) {
          setAdminAccessNotice('Las claves secretas no coinciden.');
          return;
        }
        const created = await createAdminCredential(secret);
        privateKey = created.privateKey;
        const nonce = bytesToBase64(randomBytes(24));
        const signature = await signAdminAuth(privateKey, 'adminCredentialSet', addr, nonce);
        update = { type: 'adminCredentialSet', ...created.credential, nonce, signature };
      } else {
        privateKey = await unlockAdminCredential(shared.adminCredential, secret);
        const nonce = bytesToBase64(randomBytes(24));
        const signature = await signAdminAuth(privateKey, 'adminAccessAttempt', addr, nonce);
        update = { type: 'adminAccessAttempt', nonce, signature };
      }
      ADMIN_UNLOCKED_KEYS.set(addr, privateKey);
      session.send(update);
      setAdminAccessProfileKeyDraft('');
      setAdminAccessKeyDraft('');
      setAdminAccessKeyConfirmDraft('');
      setAdminAccessNotice(hasCredential ? 'Verificando el acceso seguro de P@nd@S…' : 'Creando la credencial segura de P@nd@S…');
      if (window.location.hash === '#admin') {
        window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}`);
      }
    } catch {
      if (hasCredential) {
        try { session.send({ type: 'adminLoginFailed' }); } catch { /* Local feedback still applies if sending is unavailable. */ }
        const failures = Math.min(ADMIN_MAX_ATTEMPTS, (Number(failedAttempts.failures) || 0) + 1);
        setAdminAccessNotice(failures >= ADMIN_MAX_ATTEMPTS
          ? 'Clave incorrecta. Has agotado 3 intentos; este dispositivo queda bloqueado durante 10 minutos.'
          : `Clave secreta incorrecta. Intento ${failures} de ${ADMIN_MAX_ATTEMPTS}; al tercer error se bloqueará el acceso por 10 minutos.`);
      } else {
        setAdminAccessNotice('No se pudo crear la credencial segura en este dispositivo.');
      }
      setAdminAccessKeyDraft('');
      setAdminAccessKeyConfirmDraft('');
    }
  }

  async function requestAdminAccess(event) {
    if (event) event.preventDefault();
    const addr = String(session.selfAddr || '');
    const name = String(adminAccessNameDraft || '').trim();
    const profileKey = String(adminAccessProfileKeyDraft || '');
    const secret = String(adminAccessKeyDraft || '');
    if (!addr) {
      setAdminAccessNotice('Espera a que la sala asigne tu identidad e inténtalo de nuevo.');
      return;
    }
    if (normalizeProfileName(name) !== normalizeProfileName(OFFICIAL_ADMIN_NICK)) {
      setAdminAccessNotice('El acceso de admin está reservado al perfil P@nd@S.');
      return;
    }
    if (!claveValida(profileKey)) {
      setAdminAccessNotice('Escribe la clave de entrada de 8 caracteres del perfil P@nd@S.');
      return;
    }
    if (!validAdminSecret(secret)) {
      setAdminAccessNotice(`La clave secreta de admin debe tener entre ${ADMIN_SECRET_MIN_LENGTH} y ${ADMIN_SECRET_MAX_LENGTH} caracteres.`);
      return;
    }
    const shared = goldPureRef.current || goldPure;
    const failedAttempts = shared.adminLoginAttempts?.[addr] || {};
    const lockedUntil = Number(failedAttempts.lockedUntil) || 0;
    if (lockedUntil > Date.now()) {
      setAdminAccessNotice(`Acceso bloqueado por intentos fallidos. Vuelve a intentarlo en ${formatTime(lockedUntil - Date.now())}.`);
      return;
    }
    const officialProfileId = accountIdFromName(OFFICIAL_ADMIN_NICK);
    const canBootstrap = !shared.adminCredential
      && !shared.appProfiles?.[officialProfileId]
      && !(shared.sharedAdmins || []).length
      && !shared.primaryAdmin;
    if (canBootstrap) {
      if (secret !== String(adminAccessKeyConfirmDraft || '')) {
        setAdminAccessNotice('Las claves secretas no coinciden.');
        return;
      }
      try {
        const pinHash = await hashPlayerCredential(profileKey, OFFICIAL_ADMIN_NICK);
        const created = await createAdminCredential(secret);
        const nonce = bytesToBase64(randomBytes(24));
        const signature = await signAdminAuth(created.privateKey, 'adminBootstrap', addr, nonce);
        ADMIN_UNLOCKED_KEYS.set(addr, created.privateKey);
        session.send({
          type: 'adminBootstrap', profileId: officialProfileId, name: OFFICIAL_ADMIN_NICK,
          pinHash, pinDigits: 8, pinVersion: 3, ...created.credential, nonce, signature,
        });
        setAdminAccessNotice('Registro inicial enviado. Este admin quedará reservado a P@nd@S en esta sala.');
      } catch {
        ADMIN_UNLOCKED_KEYS.delete(addr);
        setAdminAccessNotice('No se pudo registrar el admin inicial. Comprueba el navegador e inténtalo de nuevo.');
      }
      return;
    }
    try {
      const pinHash = await hashPlayerCredential(profileKey, OFFICIAL_ADMIN_NICK);
      const requestId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      adminIdentityRequestRef.current = requestId;
      pendingAdminSecretRef.current = secret;
      session.send({
        type: 'playerProfileLogin',
        profileId: accountIdFromName(OFFICIAL_ADMIN_NICK),
        name: OFFICIAL_ADMIN_NICK,
        pinHash,
        pinDigits: 8,
        pinVersion: 3,
        requestId,
      });
      setAdminAccessNotice('Verificando el perfil P@nd@S antes de comprobar la clave secreta de admin…');
    } catch {
      adminIdentityRequestRef.current = '';
      pendingAdminSecretRef.current = '';
      setAdminAccessNotice('No se pudo enviar la verificación a la sala. Inténtalo de nuevo.');
    }
  }

  async function saveAdminKey(event) {
    if (event) event.preventDefault();
    const addr = String(session.selfAddr || '');
    const unlockedKey = ADMIN_UNLOCKED_KEYS.get(addr);
    const currentSecret = String(adminCurrentSecretDraft || '');
    const nextSecret = String(adminKeyDraft || '');
    if (!isSharedAppAdministrator(goldPure, addr) || !unlockedKey) {
      setAdminKeyNotice('Vuelve a entrar por el enlace privado de admin para desbloquear la credencial en este dispositivo.');
      return;
    }
    if (!validAdminSecret(nextSecret) || !validAdminSecret(adminKeyConfirmDraft)) {
      setAdminKeyNotice(`La nueva clave debe tener entre ${ADMIN_SECRET_MIN_LENGTH} y ${ADMIN_SECRET_MAX_LENGTH} caracteres.`);
      return;
    }
    if (nextSecret !== adminKeyConfirmDraft) {
      setAdminKeyNotice('Las claves nuevas no coinciden.');
      return;
    }
    if (!validAdminSecret(currentSecret)) {
      setAdminKeyNotice('Escribe tu clave secreta actual para confirmar el cambio.');
      return;
    }
    try {
      const currentKey = await unlockAdminCredential(goldPure.adminCredential, currentSecret);
      const nonce = bytesToBase64(randomBytes(24));
      const signature = await signAdminAuth(currentKey, 'adminCredentialRotate', addr, nonce);
      const created = await createAdminCredential(nextSecret);
      session.send({ type: 'adminCredentialRotate', ...created.credential, nonce, signature });
      ADMIN_UNLOCKED_KEYS.set(addr, created.privateKey);
      setAdminKeyDraft('');
      setAdminKeyConfirmDraft('');
      setAdminCurrentSecretDraft('');
      setAdminKeyNotice('Clave secreta cambiada y guardada de forma cifrada.');
    } catch {
      setAdminCurrentSecretDraft('');
      setAdminKeyNotice('No se pudo cambiar la clave. Comprueba la clave actual y vuelve a intentarlo.');
    }
  }

  function approveAdminRequest(request) {
    if (!isSharedAppAdministrator(goldPure, session.selfAddr) || !request?.addr) return;
    try {
      session.send({ type: 'admin_approved', addr: request.addr });
      setAdminRequestPrompt(null);
      setAdminAccessNotice('Aprobación enviada a la sala.');
    } catch {
      setAdminAccessNotice('No se pudo aprobar este dispositivo. Inténtalo de nuevo.');
    }
  }

  function rejectAdminRequest(request) {
    if (!isSharedAppAdministrator(goldPure, session.selfAddr) || !request?.addr) return;
    try {
      session.send({ type: 'admin_rejected', addr: request.addr });
      setAdminRequestPrompt(null);
      setAdminAccessNotice('Solicitud rechazada.');
    } catch {
      setAdminAccessNotice('No se pudo rechazar la solicitud. Inténtalo de nuevo.');
    }
  }

  function exitAdminMode() {
    try {
      session.send({ type: 'admin_logout' });
      ADMIN_UNLOCKED_KEYS.delete(String(session.selfAddr || ''));
      setAdminPanelOpen(false);
      setAdminUserPreview(false);
      setAdminAccessNotice('');
      closeAppSession();
    } catch {
      setAdminAccessNotice('No se pudo salir del modo admin. Inténtalo de nuevo.');
    }
  }

  function refreshPage() {
    try {
      const activeAddr = String(session.selfAddr || '');
      const activeIsAdmin = !!activeAddr && isSharedAppAdministrator(goldPureRef.current || goldPure, activeAddr);
      const activeProfileId = String(activeIsAdmin
        ? accountIdFromName(OFFICIAL_ADMIN_NICK)
        : goldPure.profileByAddr?.[activeAddr] || '');
      if ((hasEntered || activeIsAdmin) && activeAddr && activeProfileId && !offlineLocalSession) {
        const activeProfileName = String(activeIsAdmin
          ? goldPure.appProfiles?.[activeProfileId]?.name || OFFICIAL_ADMIN_NICK
          : goldPure.appProfiles?.[activeProfileId]?.name || entryNameDraft || session.selfName || '')
          .trim().replace(/\s+/g, ' ').slice(0, 24);
        rememberSignedInSession(activeAddr, activeProfileId, activeProfileName);
      }
      const nameToKeep = String(readEntryName(session.selfAddr) || entryNameDraft || session.selfName || '')
        .trim().replace(/\s+/g, ' ').slice(0, 24);
      if (nameToKeep) {
        window.localStorage.setItem(LOCAL_ENTRY_NAME_KEY, nameToKeep);
        window.localStorage.setItem(PLAYER_NAME_STORAGE_KEY, nameToKeep);
        if (session.selfAddr) window.localStorage.setItem(profileNameStorageKey(session.selfAddr), nameToKeep);
      }
      const savedView = JSON.stringify({ mode, isSolo, entered: hasEntered || activeIsAdmin || !!nameToKeep });
      window.localStorage.setItem(APP_VIEW_STORAGE_KEY, savedView);
      window.sessionStorage.setItem(APP_VIEW_STORAGE_KEY, savedView);
      window.sessionStorage.setItem(LOCAL_ENTRY_NAME_KEY, nameToKeep);
      window.localStorage.setItem(LOCAL_TRIVIA_STATE_KEY, JSON.stringify({
        choice: soloGame,
        written: soloWrittenGame,
        word: soloWordGame,
        order: soloOrderGame,
      }));
      const stopSnapshot = stopOfflineGame || stopSharedGame;
      if (hasStopSnapshot(stopSnapshot)) window.localStorage.setItem(STOP_STORAGE_KEY, JSON.stringify(stopSnapshot));
    } catch { /* Reload still proceeds; shared rounds replay from the room log. */ }
    window.location.reload();
  }

  function changeEntryName() {
    setEntryNameDraft(readEntryName(session.selfAddr));
    setEntryNotice('');
    setHasEntered(false);
  }

  function openSelfProfile(name = '') {
    const addr = String(session.selfAddr || '');
    if (!addr || autoProfileOpenedRef.current) return;
    autoProfileOpenedRef.current = true;
    setHasEnteredWaitingRoom(false);
    setMode('home');
    setIsSolo(false);
    setPendingGame('');
    setPendingRoomMode('');
    setLateJoin(null);
    setProfilePlayer({ addr, name: String(name || readEntryName(addr) || session.selfName || 'Jugador') });
  }

  function closeProfile() {
    const isEntryProfile = !!profilePlayer
      && profilePlayer.addr === (session.selfAddr || localIdentity)
      && !hasEnteredWaitingRoom;
    setProfilePlayer(null);
    if (isEntryProfile) {
      setMode('home');
      setIsSolo(false);
      setHasEnteredWaitingRoom(true);
    }
  }

  function leaveCurrentRoomBeforeNavigation() {
    const addr = String(session.selfAddr || '');
    const activeMode = modeRef.current;
    if (!addr || isSolo) return;
    const send = (payload) => { try { session.send(payload); } catch { /* Best effort; the room presence heartbeat also expires. */ } };

    if (activeMode === 'written') {
      setWrittenPresence((current) => { const next = { ...current }; delete next[addr]; return next; });
      try { session.realtime.send({ type: 'writtenPresenceLeave', gameMode: 'written' }); } catch { /* Shared leave below is best effort. */ }
      send({ type: 'writtenLeave', roomId: WRITTEN_ROOM_ID });
    } else if (activeMode === 'simon') {
      const playing = ['rolling', 'reroll', 'rollReveal', 'choosing', 'preview', 'active', 'roundResult'].includes(simonGame.phase)
        && simonGame.players.some((player) => player.addr === addr);
      if (playing) send({ type: 'simonAbandon', roomId: selectedSimonRoomId, matchId: simonGame.matchId });
      else {
        if (simonQueue.some((player) => player.addr === addr)) send({ type: 'simonQueueLeave', roomId: selectedSimonRoomId });
        if ((simonGame.salaSimonGlobal?.jugadores || []).some((player) => player.addr === addr)) {
          send({ type: 'simonRoomLeave', roomId: selectedSimonRoomId });
        }
      }
    } else if (activeMode === 'stop') {
      const queued = (stopSharedGame.turnQueue || []).some((player) => player.addr === addr);
      const seated = (stopSharedGame.players || []).some((player) => player.addr === addr);
      if (queued || seated) send({ type: 'stopAbandon', roomId: selectedStopRoomId });
    } else if (activeMode === 'poker') {
      const inHand = pokerGame.phase === 'betting' && pokerGame.handPlayers.some((player) => player.addr === addr);
      if (inHand) send({ type: 'pokerAbandon', roomId: selectedPokerRoomId });
      else if ((pokerGame.turnQueue || []).some((player) => player.addr === addr)) send({ type: 'pokerQueueLeave', roomId: selectedPokerRoomId });
      else if ((pokerGame.players || []).some((player) => player.addr === addr)) send({ type: 'pokerLeave', roomId: selectedPokerRoomId });
    } else if (activeMode === 'billiards') {
      const inMatch = ['rolling', 'reroll', 'rollReveal', 'choosingColor', 'playing'].includes(billiardsGame.phase)
        && (billiardsGame.matchPlayers || []).some((player) => player.addr === addr);
      if (inMatch) send({ type: 'billiardsAbandon', roomId: selectedBilliardsRoomId, matchId: billiardsGame.matchId });
      else if ((billiardsGame.turnQueue || []).some((player) => player.addr === addr)) send({ type: 'billiardsQueueLeave', roomId: selectedBilliardsRoomId });
      else if ((billiardsGame.players || []).some((player) => player.addr === addr)) send({ type: 'billiardsLeave', roomId: selectedBilliardsRoomId });
    } else if (activeMode === 'domino') {
      const inMatch = ['playing', 'roundResult'].includes(dominoGame.phase)
        && (dominoGame.matchPlayers || []).some((player) => player.addr === addr);
      if (inMatch) send({ type: 'dominoResign', roomId: selectedDominoRoomId });
      else if ((dominoGame.turnQueue || []).some((player) => player.addr === addr)) send({ type: 'dominoQueueLeave', roomId: selectedDominoRoomId });
      else if ((dominoGame.players || []).some((player) => player.addr === addr)) send({ type: 'dominoLeave', roomId: selectedDominoRoomId });
    }
  }
  leaveRoomBeforeNavigationRef.current = leaveCurrentRoomBeforeNavigation;

  function returnToHub() {
    leaveCurrentRoomBeforeNavigation();
    setLeaderboardOpen(false);
    setPlayersOpen(false);
    setPendingRoomMode('');
    setPendingGame('');
    setLateJoin(null);
    setSpectatorMode(false);
    setDismissedRoomTrivia(modeRef.current);
    setMode('home');
  }

  function closeAppSession() {
    offlineLocalSessionActive = false;
    setOfflineLocalSession(false);
    setOfflineModeNotice('');
    const addr = String(session.selfAddr || '');
    const identity = addr || localIdentity;
    // Realtime presence has no disconnect event in WebXDC, so explicitly tell
    // peers to remove this device before stopping its heartbeat.
    try { session.realtime.send({ type: 'roomPresenceLeave', clientId: identity }); } catch { /* Presence also expires by timeout. */ }
    setRoomPresence((current) => { const next = { ...current }; delete next[identity]; return next; });
    setWrittenPresence((current) => { const next = { ...current }; delete next[identity]; return next; });
    if (addr && !isSolo && mode === 'written') {
      try { session.realtime.send({ type: 'writtenPresenceLeave', gameMode: 'written' }); } catch { /* Shared leave below is the fallback. */ }
      try { session.send({ type: 'writtenLeave', roomId: WRITTEN_ROOM_ID }); } catch { /* The queued send may retry. */ }
    }
    if (addr && !isSolo && mode === 'simon') {
      const participating = ['rolling', 'reroll', 'rollReveal', 'choosing', 'preview', 'active', 'roundResult'].includes(simonGame.phase)
        && simonGame.players.some((player) => player.addr === addr);
      try {
        if (participating) session.send({ type: 'simonAbandon', roomId: selectedSimonRoomId, matchId: simonGame.matchId });
        else {
          if (simonQueue.some((player) => player.addr === addr)) session.send({ type: 'simonQueueLeave', roomId: selectedSimonRoomId });
          session.send({ type: 'simonRoomLeave', roomId: selectedSimonRoomId });
        }
      } catch { /* Leave/abandon is best effort; presence is still removed. */ }
    }
    if (addr && !isSolo && mode === 'stop' && (stopIsPlayer || stopIsQueued)) {
      try { session.send({ type: 'stopAbandon', roomId: selectedStopRoomId }); } catch { /* The queued send may retry. */ }
    }
    if (addr && !isSolo && mode === 'poker') {
      try {
        if (pokerGame.phase === 'betting' && pokerGame.handPlayers.some((player) => player.addr === addr)) {
          session.send({ type: 'pokerAbandon', roomId: selectedPokerRoomId });
        } else if (pokerGame.turnQueue.some((player) => player.addr === addr)) {
          session.send({ type: 'pokerQueueLeave', roomId: selectedPokerRoomId });
        } else if (pokerGame.players.some((player) => player.addr === addr)) {
          session.send({ type: 'pokerLeave', roomId: selectedPokerRoomId });
        }
      } catch { /* The queued send may retry. */ }
    }
    if (addr && !isSolo && mode === 'billiards') {
      try {
        if (['rolling', 'reroll', 'rollReveal', 'choosingColor', 'playing'].includes(billiardsGame.phase)
          && billiardsGame.matchPlayers.some((player) => player.addr === addr)) {
          session.send({ type: 'billiardsAbandon', roomId: selectedBilliardsRoomId, matchId: billiardsGame.matchId });
        } else if (billiardsGame.turnQueue.some((player) => player.addr === addr)) {
          session.send({ type: 'billiardsQueueLeave', roomId: selectedBilliardsRoomId });
        } else if (billiardsGame.players.some((player) => player.addr === addr)) {
          session.send({ type: 'billiardsLeave', roomId: selectedBilliardsRoomId });
        }
      } catch { /* The queued send may retry. */ }
    }
    if (addr && !isSolo && mode === 'domino') {
      try {
        if (['playing', 'roundResult'].includes(dominoGame.phase)
          && dominoGame.matchPlayers.some((player) => player.addr === addr)) {
          session.send({ type: 'dominoResign', roomId: selectedDominoRoomId });
        } else if (dominoGame.turnQueue.some((player) => player.addr === addr)
          || dominoGame.players.some((player) => player.addr === addr)) {
          session.send({ type: 'dominoLeave', roomId: selectedDominoRoomId });
        }
      } catch { /* The queued send may retry. */ }
    }
    const nameKeys = [LOCAL_ENTRY_NAME_KEY, PLAYER_NAME_STORAGE_KEY, LEGACY_ENTRY_NAME_KEY, OLDER_ENTRY_NAME_KEY];
    [window.localStorage, window.sessionStorage].forEach((storage) => {
      try { nameKeys.forEach((key) => storage.removeItem(key)); } catch { /* Continue clearing other session data. */ }
    });
    // Keep only a prefilled name for the next visit; explicit logout still clears
    // the remembered login keys and does not automatically reopen the session.
    rememberEntryName(entryNameDraft || readEntryName(addr));
    try {
      window.localStorage.removeItem(APP_VIEW_STORAGE_KEY);
      window.sessionStorage.removeItem(APP_VIEW_STORAGE_KEY);
      window.localStorage.removeItem(SIGNED_IN_SESSION_KEY);
      window.sessionStorage.removeItem(SIGNED_IN_SESSION_KEY);
      window.sessionStorage.removeItem(HOLIDAY_AUTO_START_SESSION_KEY);
      if (addr) window.localStorage.removeItem(profileNameStorageKey(addr));
    } catch { /* The in-memory session still closes. */ }
    setEntryNameDraft(readRememberedEntryName());
    entryProfileSentRef.current = '';
    entrySoundPlayedRef.current = '';
    explicitSoloRef.current = false;
    setEntryNameDraft(readRememberedEntryName());
    setEntryKeyDraft('');
    setEntryNewPinDraft('');
    setEntryNewPinConfirmDraft('');
    setEntryNotice('');
    setHasEntered(false);
    setHasEnteredWaitingRoom(false);
    autoProfileOpenedRef.current = false;
    setHasChosenEntryGame(false);
    setMode('home');
    setIsSolo(false);
    setSpectatorMode(false);
    setPendingGame('');
    setPendingRoomMode('');
    setLateJoin(null);
    setDismissedRoomTrivia('');
    setProfilePlayer(null);
    setStoreOpen(false);
  }

  function enterOfflineSolo() {
    const name = String(entryNameDraft || '').trim().replace(/\s+/g, ' ').slice(0, 24);
    if (name.length < 2) {
      setEntryNotice('Escribe un nombre de al menos 2 caracteres para jugar en modo local.');
      entryNameInputRef.current?.focus();
      return;
    }
    rememberEntryName(name);
    try {
      window.localStorage.setItem(LOCAL_ENTRY_NAME_KEY, name);
      window.localStorage.setItem(PLAYER_NAME_STORAGE_KEY, name);
    } catch { /* El nombre queda disponible en el estado local de esta sesión. */ }
    entryProfileRequestRef.current = '';
    entryRegistrationRequestRef.current = '';
    entryRegistrationInviteRef.current = '';
    offlineLocalSessionActive = true;
    setOfflineLocalSession(true);
    setOfflineModeNotice('Sesión local: puedes jugar en solitario. Para entrar a salas compartidas, inicia sesión cuando tengas conexión.');
    setEntryNameDraft(name);
    setEntryKeyDraft('');
    setEntryNotice('');
    setHasEntered(true);
    setHasEnteredWaitingRoom(true);
    setHasChosenEntryGame(true);
    setPendingGame('');
    setPendingRoomMode('');
    setLateJoin(null);
    setProfilePlayer(null);
    setSpectatorMode(false);
    setIsSolo(true);
    setMode('home');
  }

  async function enterApp(event) {
    if (event) event.preventDefault();
    const name = String(entryNameDraft || '').trim().replace(/\s+/g, ' ').slice(0, 24);
    const key = String(entryKeyDraft || '').trim();
    const legacyUpgrade = entryMode === 'recover' && legacyPinUpdateRequired;
    if (!name || name.length < 2) {
      setEntryNotice('Escribe un nombre de al menos 2 caracteres.');
      entryNameInputRef.current?.focus();
      return;
    }
    const currentPinLength = legacyUpgrade ? legacyPinLength : 8;
    if (legacyUpgrade ? !new RegExp(`^\\d{${currentPinLength}}$`).test(key) : !claveValida(key)) {
      setEntryNotice(legacyUpgrade ? `Escribe el PIN anterior de ${currentPinLength} cifras.` : 'La clave debe tener 8 caracteres, solo letras, números, - o _.');
      return;
    }
    if (legacyUpgrade) {
      const newPin = String(entryNewPinDraft || '').trim();
      const confirmation = String(entryNewPinConfirmDraft || '').trim();
      if (!/^\d{6}$/.test(newPin)) {
        setEntryNotice('El PIN nuevo debe tener exactamente 6 cifras.');
        return;
      }
      if (newPin !== confirmation) {
        setEntryNotice('Las claves nuevas no coinciden.');
        return;
      }
    }
    const entrySoundSignature = `${session.selfAddr || localIdentity}:home:true`;
    if (localSoundId && entrySoundPlayedRef.current !== entrySoundSignature) {
      entrySoundPlayedRef.current = entrySoundSignature;
      playCosmeticSound(localSoundId);
    }
    let pinHash;
    let newPinHash = '';
    let adminKeyProof = '';
    try {
      pinHash = legacyUpgrade
        ? Number(recoverProfile?.pinVersion) === 2 ? await hashPlayerPinV2(key, name) : await hashPlayerPin(key, name)
        : await hashPlayerCredential(key, name);
      if (legacyUpgrade) newPinHash = await hashPlayerCredential(entryNewPinDraft, name);
      if (entryMode === 'recover' && normalizeProfileName(name) === normalizeProfileName(OFFICIAL_ADMIN_NICK)) {
        adminKeyProof = await hashAdminCredential(key);
      }
    } catch { setEntryNotice('No se pudo comprobar la clave en este dispositivo.'); return; }
    const requestId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    let entryCredentialSaved = false;
    if (rememberEntryCredentials) {
      entryCredentialSaved = rememberEntryCredential(name, key);
      if (entryCredentialSaved) rememberEntryName(name);
    } else {
      clearRememberedEntryCredential();
    }
    entryRegistrationInviteRef.current = entryMode === 'create'
      ? String(entryInviteIdDraft || '').trim().toUpperCase().slice(0, 40)
      : '';
    entryProfileRequestRef.current = requestId;
    const requestStatus = entryMode === 'create' ? 'Creando el perfil compartido…' : legacyUpgrade ? 'Actualizando el PIN y recuperando el perfil…' : 'Comprobando nombre y PIN…';
    const storageNotice = rememberEntryCredentials && !entryCredentialSaved
      ? ' El navegador no permitió guardar el nick y la clave en este dispositivo.'
      : rememberEntryCredentials ? ' Nick y clave guardados en este dispositivo.' : '';
    setEntryNotice(`${requestStatus}${storageNotice}`);
    try {
      session.send({
        type: entryMode === 'create' ? 'playerProfileCreate' : 'playerProfileLogin',
        profileId: accountIdFromName(name),
        name,
        pinHash,
        ...(adminKeyProof ? { adminKeyProof } : {}),
        pinDigits: 8,
        pinVersion: 3,
        ...(legacyUpgrade ? { newPinHash, newPinDigits: 8, newPinVersion: 3 } : {}),
        requestId,
      });
      // Let new users enter immediately while the shared profile update is
      // being acknowledged. A later rejection returns them to this form.
      if (entryMode === 'create') {
        // A new profile can play locally while the room confirms its shared
        // record. Successful confirmation below restores shared-room access.
        offlineLocalSessionActive = true;
        setOfflineLocalSession(true);
        setOfflineModeNotice('Perfil enviado. Puedes jugar en solitario mientras la sala confirma tu registro.');
        setHasEntered(true);
        setHasEnteredWaitingRoom(true);
      }
      // The profile-check effect handles a reply whenever the shared update arrives.
      window.setTimeout(() => {
        if (entryProfileRequestRef.current !== requestId) return;
        setEntryNotice('');
      }, 10_000);
    } catch {
      entryProfileRequestRef.current = '';
      setEntryNotice('No se pudo enviar la solicitud a la sala. Inténtalo de nuevo.');
    }
  }

  function chooseRoomAccent(color) {
    const selected = ROOM_ACCENT_OPTIONS.some((option) => option.value === color) ? color : '';
    const next = { ...roomAccentColors };
    if (selected) next[roomAccentKey] = selected;
    else delete next[roomAccentKey];
    setRoomAccentColors(next);
    try { window.localStorage.setItem(ROOM_ACCENT_STORAGE_KEY, JSON.stringify(next)); }
    catch { /* The selection still applies for this page session. */ }
    setRoomAccentPickerOpen(false);
  }

  function toggleHolidayMusic() {
    setHolidayAudioMessage('');
    const nextEnabled = !holidayMusicOn;
    holidayMusicEnabledRef.current = nextEnabled;
    holidayManualStartRef.current = nextEnabled;
    const preference = nextEnabled ? 'on' : 'off';
    // Persist synchronously in the click handler so a quick page refresh cannot
    // race the state effect and restore the previous enabled preference.
    try { window.localStorage.setItem('trivia-holiday-jingle', preference); } catch { /* Use session storage below. */ }
    try { window.sessionStorage.setItem('trivia-holiday-jingle', preference); } catch { /* Keep the choice in component state. */ }
    if (!nextEnabled) {
      if (holidayAudioRef.current) holidayAudioRef.current._holidayMusicWanted = false;
      holidayAudioRef.current?.pause();
      setHolidayMusicOn(false);
      return;
    }
    setHolidayMusicOn(true);
  }

  async function changeProfileCredential(event) {
    if (event) event.preventDefault();
    if (!profileIsSelf || !session.selfAddr) return;
    const currentKey = String(profileCredentialCurrentDraft || '');
    const nextKey = String(profileCredentialDraft || '');
    const confirmation = String(profileCredentialConfirmDraft || '');
    const profile = goldPure.appProfiles?.[profileAccountId];
    if (!profile) { setProfileCredentialNotice('No se encontró el perfil compartido para cambiar la clave.'); return; }
    if (!claveValida(currentKey)) { setProfileCredentialNotice('Escribe la clave actual de 8 caracteres.'); return; }
    if (!claveValida(nextKey)) { setProfileCredentialNotice('La nueva clave debe tener 8 caracteres: letras, números, - o _.'); return; }
    if (nextKey !== confirmation) { setProfileCredentialNotice('Las claves nuevas no coinciden.'); return; }
    try {
      const currentPinHash = await hashPlayerCredential(currentKey, profile.name || profilePlayer.name);
      const pinHash = await hashPlayerCredential(nextKey, profile.name || profilePlayer.name);
      const requestId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      profileCredentialRequestRef.current = requestId;
      session.send({ type: 'playerProfileChangeKey', currentPinHash, pinHash, pinDigits: 8, pinVersion: 3, requestId });
      setProfileCredentialCurrentDraft('');
      setProfileCredentialDraft('');
      setProfileCredentialConfirmDraft('');
      setProfileCredentialNotice('Comprobando la clave actual…');
    } catch {
      profileCredentialRequestRef.current = '';
      setProfileCredentialNotice('No se pudo enviar el cambio. Espera un momento e inténtalo de nuevo.');
    }
  }

  async function saveProfilePin(event) {
    if (event) event.preventDefault();
    if (!profileIsSelf) return;
    const pin = String(profilePinDraft || '');
    if (!/^[A-Za-z0-9]{4}$/.test(pin)) {
      setProfilePinNotice('La clave debe tener exactamente 4 letras o números.');
      return;
    }
    try {
      const hash = await hashProfilePin(pin, session.selfAddr);
      window.localStorage.setItem(profilePinStorageKey(session.selfAddr), hash);
      setProfilePinConfigured(true);
      setProfilePinUnlocked(true);
      setProfilePinDraft('');
      setProfilePinNotice('Clave guardada en este dispositivo.');
    } catch {
      setProfilePinNotice('No se pudo guardar la clave en este dispositivo.');
    }
  }

  async function unlockProfile(event) {
    if (event) event.preventDefault();
    if (!profileIsSelf) return;
    const pin = String(profilePinDraft || '');
    if (!/^[A-Za-z0-9]{4}$/.test(pin)) {
      setProfilePinNotice('Escribe los 4 caracteres de tu clave.');
      return;
    }
    try {
      const storedHash = window.localStorage.getItem(profilePinStorageKey(session.selfAddr));
      const enteredHash = await hashProfilePin(pin, session.selfAddr);
      if (storedHash && enteredHash === storedHash) {
        setProfilePinUnlocked(true);
        setProfilePinDraft('');
        setProfilePinNotice('Perfil desbloqueado.');
      } else {
        setProfilePinNotice('Clave incorrecta.');
      }
    } catch {
      setProfilePinNotice('No se pudo comprobar la clave en este dispositivo.');
    }
  }

  function removeProfilePin() {
    if (!profileIsSelf || !profilePinUnlocked) return;
    try {
      window.localStorage.removeItem(profilePinStorageKey(session.selfAddr));
      setProfilePinConfigured(false);
      setProfilePinUnlocked(true);
      setProfilePinDraft('');
      setProfilePinNotice('Clave opcional eliminada.');
    } catch {
      setProfilePinNotice('No se pudo quitar la clave en este dispositivo.');
    }
  }

  function suggestProfileName() {
    const base = profileNameDraft.trim().replace(/\s+/g, ' ').slice(0, 24);
    const occupied = new Set(Object.entries(game.profileNames || {})
      .filter(([addr]) => addr !== session.selfAddr)
      .map(([, profile]) => normalizeProfileName(profile?.name)));
    let candidate = base;
    for (let suffix = 1; suffix <= 999; suffix++) {
      const digits = String(suffix);
      candidate = `${base.slice(0, Math.max(0, 24 - digits.length))}${digits}`;
      if (!occupied.has(normalizeProfileName(candidate))) break;
    }
    setProfileNameDraft(candidate);
    setProfileNotice('Prueba el nombre diferenciado y pulsa Guardar.');
  }

  function setShopItemPrice(itemId, price) {
    if (!isAppAdmin) return;
    const item = SHOP_ITEMS.find((entry) => entry.id === itemId && !entry.adminOnly);
    const nextPrice = Number(price);
    if (!item || !Number.isSafeInteger(nextPrice) || nextPrice < 1 || nextPrice > 100000) {
      setEconomyNotice('Elige un artículo y un precio entero entre 1 y 100.000 puntos.');
      return;
    }
    try {
      session.send({ type: 'shopPriceSet', itemId, price: nextPrice });
      setEconomyNotice(`Precio de «${item.name}» actualizado para toda la sala.`);
    } catch {
      setEconomyNotice('No se pudo actualizar el precio. Espera un momento e inténtalo de nuevo.');
    }
  }

  function setShopItemRestriction(itemId, restricted) {
    if (!isAppAdmin) return;
    try {
      session.send({ type: 'shopRestrictionSet', itemId, restricted: !!restricted });
      setEconomyNotice(restricted ? 'Artículo restringido en toda la sala.' : 'Artículo habilitado para la tienda.');
    } catch { setEconomyNotice('No se pudo cambiar la restricción. Inténtalo de nuevo.'); }
  }

  function setDonationPrizeItem(itemId, active) {
    if (!isAppAdmin) return;
    try {
      session.send({ type: 'donationPrizeCatalogSet', itemId, active: !!active });
      setEconomyNotice(active ? 'Efecto añadido al catálogo exclusivo de premios por donación.' : 'Efecto retirado del catálogo de premios por donación.');
    } catch { setEconomyNotice('No se pudo actualizar la lista de premios. Inténtalo de nuevo.'); }
  }

  function createDonationKey(itemIds, targetAddr = '') {
    if (!isAppAdmin || !Array.isArray(itemIds) || !itemIds.length) {
      if (targetAddr) setProfileNotice('Activa al menos un premio para donantes en Administrar tienda y premios antes de generar la clave.');
      return;
    }
    let key = '';
    try {
      const bytes = new Uint8Array(8);
      window.crypto.getRandomValues(bytes);
      key = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
    } catch {
      key = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`.replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 16);
    }
    try {
      const targetProfileId = targetAddr ? String(goldPure.profileByAddr?.[targetAddr] || '') : '';
      if (targetAddr && !targetProfileId) {
        setProfileNotice('No se pudo asociar la clave al perfil del donante.');
        return;
      }
      session.send({ type: 'donationKeyCreate', key, itemIds, targetProfileId });
      const message = `CLAVE GENERADA: ${key} · ${itemIds.length} opción(es) · un solo canje${targetAddr ? ' para este perfil' : ''}.`;
      setGeneratedDonationCode(key);
      setDonationCodeNotice(message);
      if (targetAddr) setProfileNotice(message);
    } catch { setDonationCodeNotice('No se pudo generar la clave. Espera un momento e inténtalo otra vez.'); }
  }

  function redeemDonationKey(key) {
    const addr = String(session.selfAddr || '');
    const redeemKey = String(key || '').trim().toUpperCase();
    if (!addr) { setDonationCodeNotice('Espera a que la sala asigne tu identidad.'); return; }
    if (!redeemKey) { setDonationCodeNotice('Escribe una clave para abrir la tienda de donantes.'); return; }
    const explainRejection = (shared, account) => {
      const record = shared.donationKeys?.[redeemKey];
      const claim = shared.donationClaims?.[account];
      if (!record) return 'La clave no aparece en el historial compartido de esta sala. Comprueba que copiaste el código completo y que se generó aquí.';
      if (record.claimedBy) return 'Esta clave ya fue canjeada y es de un solo uso.';
      if (record.targetProfileId && record.targetProfileId !== account) return 'Esta clave está vinculada a otro perfil. Ábrela desde el perfil al que se entregó.';
      if (claim || shared.donationRewards?.[account]) return 'Este perfil ya tiene un acceso o un premio de donante. No puede canjear otro código.';
      return 'La sala no aceptó el canje. Comprueba que el perfil esté registrado en esta sala y vuelve a intentarlo.';
    };
    try {
      session.send({ type: 'donationKeyRedeem', key: redeemKey });
      setDonationCodeNotice('Comprobando la clave…');
      let checks = 0;
      const timer = window.setInterval(() => {
        checks += 1;
        const shared = goldPureRef.current || {};
        const account = shared.profileByAddr?.[addr] || addr;
        const claim = shared.donationClaims?.[account];
        if (claim?.status === 'open' && claim.key === redeemKey && claim.openedBy === addr) {
          window.clearInterval(timer);
          setDonationCodeNotice('Clave aceptada. Se abrió tu tienda de donantes.');
          return;
        }
        if (checks >= 60) {
          window.clearInterval(timer);
          setDonationCodeNotice(explainRejection(shared, account));
        }
      }, 250);
    } catch { setDonationCodeNotice('No se pudo enviar la clave. Inténtalo de nuevo.'); }
  }

  async function copyDonationCode(code) {
    const value = String(code || '').trim();
    if (!value) return;
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
        copied = true;
      }
    } catch { /* Use a selection-based fallback in embedded browsers. */ }
    if (!copied) {
      const field = document.createElement('textarea');
      field.value = value;
      field.setAttribute('readonly', '');
      field.style.position = 'fixed';
      field.style.left = '-9999px';
      document.body.appendChild(field);
      field.focus();
      field.select();
      try { copied = document.execCommand('copy'); } catch { copied = false; }
      field.remove();
    }
    const message = copied ? 'Clave copiada.' : 'No se pudo copiar; mantén pulsada la clave para seleccionarla.';
    setDonationCodeNotice(message);
    setProfileNotice(message);
    return copied;
  }

  async function copyProfileMessageKey(code) {
    const value = String(code || '').trim();
    if (!value) return;
    const copied = await copyDonationCode(value);
    setProfileAdminMessageCopyNotice(copied
      ? 'Clave copiada. Pégala en la tienda de donantes para canjearla.'
      : 'No se pudo copiar; selecciona la clave del mensaje para copiarla.');
  }

  function chooseDonationPrize(itemId) {
    if (!session.selfAddr || localDonationClaim?.status !== 'open') return;
    try {
      session.send({ type: 'donationRewardChoose', itemId });
      setDonationCodeNotice('Tu elección se está aplicando al perfil.');
    } catch { setDonationCodeNotice('No se pudo aplicar el premio. Inténtalo de nuevo.'); }
  }

  function closeDonationPrizeClaim() {
    if (!session.selfAddr || localDonationClaim?.status !== 'open') return;
    try {
      session.send({ type: 'donationRewardClose' });
      setDonationCodeNotice('Acceso cerrado. Esta clave ya no podrá volver a abrirse.');
    } catch { setDonationCodeNotice('No se pudo cerrar el acceso. Inténtalo de nuevo.'); }
  }

  function buyEconomyItem(itemId) {
    try {
      session.send({ type: 'economyBuy', itemId });
      setEconomyNotice('Compra enviada a la sala.');
    } catch { setEconomyNotice('No se pudo enviar la compra. Inténtalo de nuevo.'); }
  }

  function equipEconomyItem(itemId) {
    try {
      session.send({ type: 'economyEquip', itemId });
      setEconomyNotice('Equipamiento enviado a la sala.');
    } catch { setEconomyNotice('No se pudo equipar el artículo. Inténtalo de nuevo.'); }
  }

  function addOwnedRadioAccessory(itemId) {
    if (!profileIsSelf || !session.selfAddr) return false;
    const addr = session.selfAddr;
    const item = SHOP_ITEMS.find((entry) => entry.id === itemId
      && ['nick', 'frame', 'background', 'badge', 'sound'].includes(entry.apply)
      && !entry.hiddenFromShop && !entry.adminOnly && !isRestrictedEffect(entry)
      && (!entry.djOnly || isSharedAppAdministrator(goldPure, addr) || !!goldPure.radio?.djs?.[addr]));
    const account = goldPure.profileByAddr?.[session.selfAddr] || session.selfAddr;
    if (!item || (Number(goldPure.economy?.inventories?.[account]?.[itemId]) || 0) < 1
      || isShopItemRestricted(goldPure, itemId)
      || (goldPure.donationPrizeCatalog || []).includes(itemId)) return false;
    try {
      session.send({ type: 'radioDjAccessoryAddOwned', roomId: RADIO_ROOM_ID, itemId });
      return true;
    } catch { return false; }
  }

  function unequipEconomyItem(slot) {
    try {
      session.send({ type: 'economyUnequip', slot });
      setEconomyNotice('Artículo retirado.');
    } catch { setEconomyNotice('No se pudo retirar el artículo. Inténtalo de nuevo.'); }
  }

  function giftEconomyPoints(target, amount) {
    try {
      session.send({
        type: 'economyGiftPoints', target, amount,
        name: nameFor(session.selfAddr || localIdentity, session.selfName || entryNameDraft || 'Jugador'),
      });
      setEconomyNotice('Regalo de puntos enviado.');
    } catch { setEconomyNotice('No se pudo enviar el regalo. Inténtalo de nuevo.'); }
  }

  function giftEconomyObject(target, itemId) {
    try {
      session.send({
        type: 'economyGiftObject', target, itemId,
        name: nameFor(session.selfAddr || localIdentity, session.selfName || entryNameDraft || 'Jugador'),
      });
      setEconomyNotice('Objeto regalado.');
    } catch { setEconomyNotice('No se pudo enviar el objeto. Inténtalo de nuevo.'); }
  }

  function giftEconomyRoom(itemId) {
    try {
      session.send({
        type: 'economyRoomGift',
        itemId,
        name: nameFor(session.selfAddr || localIdentity, session.selfName || entryNameDraft || 'Jugador'),
      });
      setEconomyNotice('Regalo enviado a toda la sala.');
    } catch { setEconomyNotice('No se pudo enviar el regalo. Inténtalo de nuevo.'); }
  }

  function grantDonationNick(target) {
    if (!isAppAdmin || !target || target === session.selfAddr) return;
    try {
      session.send({ type: 'donationRewardGrant', target });
      setProfileNotice('Premio de donación otorgado; Nick Arcoíris Vivo aplicado al perfil.');
    } catch {
      setProfileNotice('No se pudo otorgar el premio. Inténtalo de nuevo.');
    }
  }

  function grantDonationRewardFromAdmin() {
    const target = String(adminDonationTarget || '');
    if (!isAppAdmin || !target || target === session.selfAddr) return;
    try {
      session.send({ type: 'donationRewardGrant', target });
      const recipient = adminPointRecipients.find((person) => person.addr === target);
      setAdminDonationNotice(`Premio Nick Arcoíris Vivo otorgado a ${recipient?.name || 'el perfil seleccionado'}.`);
    } catch {
      setAdminDonationNotice('No se pudo otorgar el premio. Inténtalo de nuevo.');
    }
  }

  function prepareProfileDataBackupDownload() {
    if (!isAppAdmin) return;
    const fileName = `d-todo-un-chin-respaldo-${new Date().toISOString().slice(0, 10)}.json`;
    try {
      const backup = makeProfileDataBackup(goldPureRef.current || goldPure);
      const backupText = JSON.stringify(backup, null, 2);
      const blob = new Blob([backupText], { type: 'application/json' });
      if (profileBackupDownloadUrlRef.current) URL.revokeObjectURL(profileBackupDownloadUrlRef.current);
      const url = URL.createObjectURL(blob);
      profileBackupDownloadUrlRef.current = url;
      setProfileBackupDownload({ url, fileName });
      setProfileBackupText(backupText);
      setProfileBackupNotice('Respaldo preparado. Si el enlace de descarga no funciona en este WebView, copia el texto y guárdalo como archivo .json.');
    } catch {
      setProfileBackupNotice('No se pudo preparar el respaldo para descargar.');
    }
  }

  async function exportProfileDataBackup() {
    if (!isAppAdmin) return;
    const fileName = `d-todo-un-chin-respaldo-${new Date().toISOString().slice(0, 10)}.json`;
    try {
      const backup = makeProfileDataBackup(goldPureRef.current || goldPure);
      const backupText = JSON.stringify(backup, null, 2);
      const blob = new Blob([backupText], { type: 'application/json' });
      setProfileBackupText(backupText);
      if (typeof window.showSaveFilePicker === 'function') {
        try {
          const fileHandle = await window.showSaveFilePicker({
            suggestedName: fileName,
            types: [{ description: 'Respaldo de la app (JSON)', accept: { 'application/json': ['.json'] } }],
          });
          const writable = await fileHandle.createWritable();
          await writable.write(blob);
          await writable.close();
          setProfileBackupNotice('Respaldo guardado en la ubicación que elegiste. Consérvalo en un lugar seguro.');
          return;
        } catch {
          // Embedded hosts may reject the picker or report AbortError even when
          // no usable chooser was shown. Continue with the ordinary download.
        }
      }
      if (profileBackupDownloadUrlRef.current) URL.revokeObjectURL(profileBackupDownloadUrlRef.current);
      const url = URL.createObjectURL(blob);
      profileBackupDownloadUrlRef.current = url;
      setProfileBackupDownload({ url, fileName });
      setProfileBackupNotice('El selector de ubicación no está disponible aquí. Prueba DESCARGAR ARCHIVO; si el WebView bloquea la descarga, copia el JSON mostrado y guárdalo manualmente como archivo .json.');
    } catch {
      setProfileBackupNotice('No se pudo crear el respaldo. Comprueba el espacio disponible e inténtalo de nuevo.');
    }
  }

  async function copyProfileBackupText() {
    if (!isAppAdmin) return;
    let backupText = profileBackupText;
    try {
      if (!backupText) {
        backupText = JSON.stringify(makeProfileDataBackup(goldPureRef.current || goldPure), null, 2);
        setProfileBackupText(backupText);
      }
    } catch {
      setProfileBackupNotice('No se pudo preparar el respaldo para copiar.');
      return;
    }
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(backupText);
        copied = true;
      }
    } catch { /* Try the embedded-browser copy fallback below. */ }
    if (!copied) {
      const field = document.createElement('textarea');
      field.value = backupText;
      field.setAttribute('readonly', '');
      field.style.position = 'fixed';
      field.style.left = '-9999px';
      document.body.appendChild(field);
      field.focus();
      field.select();
      try { copied = document.execCommand('copy'); } catch { copied = false; }
      field.remove();
    }
    setProfileBackupNotice(copied
      ? 'Respaldo copiado. Pégalo en un archivo de texto y guárdalo con extensión .json.'
      : 'No se pudo copiar automáticamente. El respaldo JSON está disponible abajo para seleccionarlo y copiarlo manualmente.');
  }

  async function importProfileDataBackup(event) {
    const input = event?.currentTarget;
    const file = input?.files?.[0];
    if (input) input.value = '';
    if (!file) return;
    if (!isAppAdmin) {
      setProfileBackupNotice('Solo el perfil admin puede importar un respaldo.');
      return;
    }
    if (file.size > 2_000_000) {
      setProfileBackupNotice('El archivo supera el tamaño máximo de 2 MB.');
      return;
    }
    setProfileBackupImporting(true);
    setProfileBackupNotice('Leyendo respaldo…');
    try {
      const backup = JSON.parse(await file.text());
      if (!validProfileDataBackup(backup)) throw new Error('Formato de respaldo no válido.');
      const payload = { type: 'profileDataRestore', backup };
      const payloadBytes = new TextEncoder().encode(JSON.stringify(payload)).byteLength;
      const hostLimit = Number(window.webxdc?.sendUpdateMaxSize) || 128 * 1024;
      const safeLimit = Math.max(1024, Math.min(100_000, hostLimit - 2048));
      if (payloadBytes > safeLimit) {
        setProfileBackupNotice(`Este respaldo ocupa ${Math.ceil(payloadBytes / 1024)} KB y supera el límite seguro de una actualización (${Math.floor(safeLimit / 1024)} KB).`);
        return;
      }
      session.send(payload);
      setProfileBackupNotice('Importación enviada a la sala. Los perfiles, puntos y artículos se están restaurando para todos; cada persona puede entrar con su nick y clave anteriores.');
    } catch (error) {
      setProfileBackupNotice(error?.message === 'Formato de respaldo no válido.'
        ? error.message
        : 'No se pudo leer o importar el archivo de respaldo.');
    } finally {
      setProfileBackupImporting(false);
    }
  }

  function grantAdminPoints(event) {
    if (event) event.preventDefault();
    if (!isAppAdmin || !adminPointsTarget) return;
    const amount = Math.floor(Number(adminPointsAmount));
    if (!Number.isSafeInteger(amount) || amount < 1 || amount > 100000) {
      setAdminPointsNotice('Elige una cantidad entre 1 y 100.000 puntos.');
      return;
    }
    try {
      session.send({ type: 'economyAdminGrant', target: adminPointsTarget, amount });
      const recipient = adminPointRecipients.find((person) => person.addr === adminPointsTarget);
      setAdminPointsNotice(`${amount} puntos enviados a ${recipient?.name || 'el perfil seleccionado'}.`);
    } catch {
      setAdminPointsNotice('No se pudieron enviar los puntos. Espera un momento e inténtalo de nuevo.');
    }
  }

  function sendGiftThanks(gift) {
    if (!gift?.id || !gift.from || gift.from === localIdentity) {
      setEconomyNoticeToast(null);
      return;
    }
    try {
      session.send({
        type: 'economyGiftThanks',
        target: gift.from,
        giftId: gift.id,
        name: nameFor(session.selfAddr || localIdentity, session.selfName || entryNameDraft || 'Jugador'),
      });
      setEconomyNoticeToast(null);
    } catch {
      setEconomyNoticeToast({ ...gift, noticeType: 'gift', sendError: 'No se pudo enviar el gracias. Inténtalo de nuevo.' });
    }
  }

  function sendAdminProfileMessage(event) {
    if (event) event.preventDefault();
    const target = String(adminProfileMessageTarget || profilePlayer?.addr || '');
    if (!isAppAdmin || !target || target === session.selfAddr) return;
    const text = String(adminProfileMessageDraft || '').trim().slice(0, 240);
    if (!text) {
      setAdminProfileMessageNotice('Escribe un mensaje antes de enviarlo.');
      return;
    }
    try {
      session.send({
        type: 'adminProfileMessage',
        target,
        text,
        name: nameFor(session.selfAddr, session.selfName || entryNameDraft || 'Administradora'),
      });
      setAdminProfileMessageDraft('');
      setAdminProfileMessageTarget(target);
      setAdminProfileMessageNotice(`Mensaje enviado al perfil de ${nameFor(target, 'usuario')}.`);
    } catch {
      setAdminProfileMessageNotice('No se pudo enviar el mensaje. Inténtalo de nuevo.');
    }
  }

  function markProfileMessagesRead(messageIds) {
    const addr = session.selfAddr || localIdentity;
    const ids = Array.isArray(messageIds) ? messageIds.filter((id) => typeof id === 'string') : [];
    if (!addr || !ids.length) return;
    const next = [...new Set([...profileReadMessageIds, ...ids])].slice(-500);
    setProfileReadMessageIds(next);
    try { window.localStorage.setItem(profileReadMessagesStorageKey(addr), JSON.stringify(next)); }
    catch { /* The messages remain marked read for this page session. */ }
  }

  function deleteProfileMessage(messageId) {
    const id = String(messageId || '');
    const addr = session.selfAddr || localIdentity;
    if (!id || !addr) return;
    markProfileMessagesRead([id]);
    const next = [...new Set([...profileDeletedMessageIds, id])].slice(-500);
    setProfileDeletedMessageIds(next);
    try { window.localStorage.setItem(profileDeletedMessagesStorageKey(addr), JSON.stringify(next)); }
    catch { /* The message remains hidden for this page session. */ }
  }

  function sendProfilePrivateMessage(event) {
    if (event) event.preventDefault();
    if (!profilePlayer?.addr || profileIsSelf || isAppAdmin) return;
    if (profilePrivateTargetBlocked) {
      setProfilePvNotice('Este usuario bloqueó los mensajes de otros usuarios.');
      return;
    }
    const text = String(profilePvDraft || '').trim().slice(0, 500);
    if (!text) {
      setProfilePvNotice('Escribe un mensaje antes de enviarlo.');
      return;
    }
    try {
      session.send({
        type: 'profilePrivateMessage',
        target: profilePlayer.addr,
        text,
        name: nameFor(localIdentity, session.selfName || entryNameDraft || 'Jugador'),
      });
      setProfilePvDraft('');
      setProfilePvNotice('Mensaje enviado.');
    } catch {
      setProfilePvNotice('No se pudo enviar el mensaje. Inténtalo de nuevo.');
    }
  }

  function sendAdminDirectMessage(event) {
    if (event) event.preventDefault();
    if (!profileIsSelf || isAppAdmin) return;
    const target = String(goldPure.primaryAdmin || goldPure.sharedAdmins?.[0] || '');
    if (!target) {
      setProfilePvNotice('Todavía no aparece un administrador principal en esta sala.');
      return;
    }
    const raw = String(profilePvDraft || '').trim();
    const match = raw.match(/^@admin(?:\s+|[:,]\s*)([\s\S]+)$/i);
    if (!match || !match[1].trim()) {
      setProfilePvNotice('Escribe el mensaje con el formato @admin mensaje.');
      return;
    }
    try {
      session.send({
        type: 'profilePrivateMessage',
        target,
        text: match[1].trim().slice(0, 500),
        name: nameFor(localIdentity, session.selfName || entryNameDraft || 'Jugador'),
      });
      setProfilePvDraft('');
      setProfilePvNotice(`Mensaje directo enviado a @admin (${nameFor(target, 'administrador')}).`);
    } catch {
      setProfilePvNotice('No se pudo enviar el mensaje al admin. Inténtalo de nuevo.');
    }
  }

  function toggleProfilePvBlock(blockedAddr, blocked) {
    if (!profileIsSelf || !blockedAddr || radioUserId(blockedAddr) === APP_ADMIN_RADIO_ID) return;
    try {
      session.send({ type: 'profilePvBlock', blockedAddr, blocked });
      setProfilePvNotice(blocked ? 'Se bloquearon los mensajes de este usuario.' : 'Se permitieron de nuevo sus mensajes.');
    } catch {
      setProfilePvNotice('No se pudo actualizar el bloqueo. Inténtalo de nuevo.');
    }
  }

  function reportPaypalDonation() {
    if (!hasEntered || isAppAdmin || hasReportedPaypalDonation) return;
    setPaypalDonationNoticeText('Enviando aviso…');
    try {
      session.send({
        type: 'paypalDonationNotice',
        name: nameFor(session.selfAddr || localIdentity, session.selfName || entryNameDraft || 'Jugador'),
      });
      setPaypalDonationNoticeText('Aviso enviado a la sala.');
      setProfileNotice('Aviso enviado a la administradora.');
    } catch {
      setPaypalDonationNoticeText('No se pudo enviar el aviso. Inténtalo de nuevo.');
      setProfileNotice('No se pudo enviar el aviso. Inténtalo de nuevo.');
    }
  }

  function sendLobbySticker(stickerId) {
    const sticker = SHOP_ITEMS.find((item) => item.id === stickerId && item.category === 'sticker');
    if (!hasEntered || !sticker || (Number(localInventory[stickerId]) || 0) < 1) return;
    const soundId = localSoundId || 'v2-sonido-beso';
    try {
      session.send({
        type: 'lobbyChat', stickerId, soundId,
        name: nameFor(session.selfAddr || localIdentity, session.selfName || entryNameDraft || 'Jugador'),
      });
      playCosmeticSound(soundId);
      setLobbyChatNotice('Sticker enviado al chat.');
    } catch {
      setLobbyChatNotice('No se pudo enviar el sticker. Espera un momento e inténtalo de nuevo.');
    }
  }

  function submitLobbyChat(event) {
    if (event) event.preventDefault();
    const text = String(lobbyChatDraft || '').trim().slice(0, 280);
    if (!text) return;
    if (needsEntry) {
      setLobbyChatNotice('Regístrate para participar en el chat.');
      return;
    }
    const nowSent = Date.now();
    if (nowSent - lobbyChatLastSentRef.current < Math.max(1000, Number(window.webxdc?.sendUpdateInterval) || 1000)) {
      setLobbyChatNotice('Espera un momento antes de enviar otro mensaje.');
      return;
    }
    try {
      session.send({
        type: 'lobbyChat',
        text,
        name: nameFor(session.selfAddr || localIdentity, session.selfName || entryNameDraft || 'Jugador'),
      });
      lobbyChatLastSentRef.current = nowSent;
      setLobbyChatDraft('');
      setLobbyChatNotice('');
    } catch {
      setLobbyChatNotice('No se pudo enviar el mensaje. Inténtalo de nuevo.');
    }
  }

  function submitHubAnnouncement(event) {
    if (event) event.preventDefault();
    if (!isAppAdmin) return;
    const text = String(hubAnnouncementDraft || '').trim().slice(0, 280);
    if (!text) {
      setHubAnnouncementNotice('Escribe una frase; el mensaje actual se conserva hasta que publiques otra.');
      return;
    }
    try {
      session.send({ type: 'hubAnnouncement', text });
      setHubAnnouncementEditorOpen(false);
      setHubAnnouncementNotice('');
    } catch {
      setHubAnnouncementNotice('No se pudo guardar el aviso. Inténtalo de nuevo.');
    }
  }

  function voteForApp(rating) {
    try {
      session.send({ type: 'appRating', rating });
      setAppFeedbackNotice('¡Gracias por votar!');
    } catch {
      setAppFeedbackNotice('No se pudo enviar el voto. Inténtalo de nuevo.');
    }
  }

  function voteWithThumb() {
    const alreadyVoted = !!goldPure.appFeedback?.thumbs?.[localIdentity];
    try {
      session.send({
        type: 'appThumb',
        active: !alreadyVoted,
        name: nameFor(localIdentity, session.selfName || entryNameDraft || 'Jugador'),
      });
      setAppFeedbackNotice(alreadyVoted ? 'Voto retirado.' : '¡Gracias por apoyar la app!');
    } catch {
      setAppFeedbackNotice('No se pudo enviar el voto. Inténtalo de nuevo.');
    }
  }

  function submitAppSuggestion(event) {
    if (event) event.preventDefault();
    const text = String(appSuggestionDraft || '').trim().slice(0, 240);
    if (!text) {
      setAppFeedbackNotice('Escribe una sugerencia antes de enviarla.');
      return;
    }
    try {
      session.send({
        type: 'appSuggestion',
        text,
        name: nameFor(session.selfAddr || localIdentity, session.selfName || entryNameDraft || 'Jugador'),
      });
      setAppSuggestionDraft('');
      setAppFeedbackNotice('¡Gracias por tu sugerencia!');
    } catch {
      setAppFeedbackNotice('No se pudo enviar la sugerencia. Inténtalo de nuevo.');
    }
  }

  function chooseProfileColor(color) {
    if (!profileIsSelf || !PROFILE_COLOR_VALUES.has(color) || currentProfileColor === color) return;
    try { window.localStorage.setItem(profileColorStorageKey(session.selfAddr), color); } catch { /* Keep the current selection for this session. */ }
    try {
      session.send({ type: 'profileColor', color });
      setProfileNotice('Color guardado para la sala.');
    } catch {
      setProfileNotice('Espera un momento antes de cambiar el color.');
    }
  }

  function chooseProfileAvatar(avatar) {
    if (!profileIsSelf || !session.selfAddr || !PROFILE_AVATARS.includes(avatar) || currentProfileAvatar === avatar) return;
    try {
      session.send({ type: 'profileAvatar', avatar });
      setProfileNotice('Avatar guardado para la sala.');
    } catch {
      setProfileNotice('Espera un momento antes de cambiar el avatar.');
    }
  }

  function likeProfile() {
    if (!profilePlayer?.addr || profileIsSelf || profileLikedBySelf || pendingProfileLike === profilePlayer.addr) return;
    try {
      setPendingProfileLike(profilePlayer.addr);
      session.send({ type: 'profileLike', target: profilePlayer.addr });
    } catch {
      setPendingProfileLike('');
      setProfileLikeNotice('Espera un momento antes de volver a intentarlo.');
    }
  }

  function sendAnswer(optionIndex) {
    if (lateJoinActive || currentGame.phase !== 'active' || !question || !Number.isInteger(optionIndex) || !question.options[optionIndex]) return;
    const answerText = question.options[optionIndex].slice(0, 120);
    const name = nameFor(localIdentity, session.selfName || 'Jugador');
    const guessId = `${localIdentity}:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 8)}`;
    if (renderIsSolo) {
      dispatchSolo(soloPayload({ type: 'answer', round: currentGame.round, guessId, optionIndex, name }));
      setLocalMessage('');
      return;
    }
    const preview = { id: guessId, mode: 'choice', round: game.round, by: localIdentity, name, answer: answerText, correct: false };
    setLiveGuesses((previous) => [...previous, preview]);
    try {
      session.realtime.send({ type: 'guessPreview', gameMode: 'choice', round: game.round, guessId, answer: answerText, name });
    } catch { /* The persisted session update below remains the fallback. */ }
    try {
      session.send({ type: 'answer', round: game.round, guessId, optionIndex, name });
      setLocalMessage('');
    } catch {
      setLocalMessage('Respuesta visible para todos; espera un instante antes de volver a responder.');
    }
  }

  function sendWrittenAnswer(event) {
    if (event) event.preventDefault();
    if (lateJoinActive || currentGame.phase !== 'active' || !question || renderMode !== 'written') return;
    const answerText = writtenDraft.trim().slice(0, 120);
    if (!answerText) return;
    const name = nameFor(localIdentity, session.selfName || 'Jugador');
    const guessId = `${localIdentity}:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 8)}`;
    if (renderIsSolo) {
      dispatchSoloWritten(soloPayload({ type: 'writtenAnswer', round: currentGame.round, guessId, answer: answerText, name }));
      setWrittenDraft('');
      setLocalMessage('');
      return;
    }
    if (renderOfflineWritten) {
      dispatchFallbackWritten(soloPayload({ type: 'writtenAnswer', round: currentGame.round, guessId, answer: answerText, name }));
      setWrittenDraft('');
      setLocalMessage('');
      return;
    }
    const preview = { id: guessId, mode: 'written', round: writtenGame.round, by: localIdentity, name, answer: answerText, correct: false };
    setLiveGuesses((previous) => [...previous, preview]);
    setWrittenDraft('');
    try {
      session.realtime.send({ type: 'guessPreview', gameMode: 'written', round: writtenGame.round, guessId, answer: answerText, name });
    } catch { /* The persisted session update below remains the fallback. */ }
    try {
      session.send({ type: 'writtenAnswer', roomId: WRITTEN_ROOM_ID, round: writtenGame.round, guessId, answer: answerText, name,
        elapsedMs: Math.max(0, Math.floor(displayNow - writtenGame.startedAt)) });
      setLocalMessage('');
    } catch {
      setLocalMessage('Respuesta visible para todos; espera un instante antes de volver a responder.');
    }
  }

  function forceTriviaRestart() {
    const gameMode = ROOM_TRIVIA_MODES.has(mode) ? mode : '';
    if (!ROOM_TRIVIA_MODES.has(gameMode)) {
      setForceStartNotice('Elige una trivia para iniciar la ronda.');
      return;
    }
    const current = roomGameForMode(gameMode);
    const round = current.round + 1;
    const payload = gameMode === 'written'
      ? { type: 'writtenStartRound', roomId: WRITTEN_ROOM_ID, round, questionId: pickWrittenQuestionAvoidingRecent(current.recentConceptIds, current.questionId), questionPolicy: 'avoid-recent-v1' }
      : gameMode === 'word'
        ? { type: 'wordStartRound', round, questionId: deterministicSharedQuestionId(round, current.questionId, WORD_QUESTION_BANK.length, 101) }
        : gameMode === 'order'
          ? { type: 'orderStartRound', round, questionId: deterministicSharedQuestionId(round, current.questionId, ORDER_QUESTION_BANK.length, 211) }
          : { type: 'startRound', round, questionId: deterministicChoiceQuestionId(round, current.questionId) };
    try {
      session.send(payload);
      setForceStartNotice(session.selfAddr ? 'Iniciando la ronda…' : 'Esperando conexión con la sala…');
    } catch {
      setForceStartNotice('No se pudo iniciar ahora. Inténtalo de nuevo en un momento.');
    }
  }

  function shareRoomTrivia(nextMode) {
    if (!ROOM_TRIVIA_MODES.has(nextMode)) return;
    const requestId = ++triviaSelectionRequestRef.current;
    let attempts = 0;
    const sendSelection = () => {
      if (requestId !== triviaSelectionRequestRef.current) return;
      attempts += 1;
      try {
        session.send({ type: 'triviaActiva', mode: nextMode });
      } catch {
        if (attempts < 6) {
          window.setTimeout(sendSelection, Math.max(1_200, Number(window.webxdc?.sendUpdateInterval) || 1_000));
        }
      }
    };
    sendSelection();
  }

  function roomGameForMode(gameMode) {
    return gameMode === 'written' ? writtenGame
      : gameMode === 'word' ? wordGame
        : gameMode === 'order' ? orderGame : game;
  }

  function activeSharedTriviaMode() {
    const inProgress = (candidate) => ['active', 'resolved', 'timeout'].includes(roomGameForMode(candidate).phase);
    if (ROOM_TRIVIA_MODES.has(game.triviaActiva)) {
      return inProgress(game.triviaActiva) ? game.triviaActiva : '';
    }
    if (writtenGame.phase === 'active') return 'written';
    if (wordGame.phase === 'active') return 'word';
    if (orderGame.phase === 'active') return 'order';
    if (game.phase === 'active') return 'choice';
    return '';
  }

  function chooseGameFromHub(gameMode) {
    if (offlineLocalSession && gameMode === 'radio') {
      setOfflineModeNotice('Un Chin de Radio necesita una sala compartida. Inicia sesión con conexión para entrar.');
      return;
    }
    if (ROOM_TRIVIA_MODES.has(gameMode)) {
      openGame(gameMode, false);
      return;
    }
    setOfflineModeNotice(offlineLocalSession
      ? 'Sesión local: solo puedes iniciar partidas en solitario.'
      : '');
    setPendingGame(gameMode);
  }

  function openGame(nextMode, solo = false) {
    if (offlineLocalSession && !solo) {
      setOfflineModeNotice('Esta sesión es solo local. Inicia sesión con conexión para entrar a una sala compartida.');
      return;
    }
    setHasChosenEntryGame(true);
    const savedView = JSON.stringify({ mode: nextMode, isSolo: !!solo, entered: hasEntered });
    try { window.localStorage.setItem(APP_VIEW_STORAGE_KEY, savedView); } catch { /* Keep the selected room for this page session. */ }
    try { window.sessionStorage.setItem(APP_VIEW_STORAGE_KEY, savedView); } catch { /* Local storage remains the fallback. */ }
    try { window.sessionStorage.setItem('enTrivia', 'si'); } catch { /* Navigation still works for this page session. */ }
    explicitSoloRef.current = !!solo;
    setPendingGame('');
    setLeaderboardOpen(false);
    setPlayersOpen(false);
    setProfilePlayer(null);
    setSpectatorMode(false);
    const playSolo = solo;
    setPendingRoomMode(!playSolo && ROOM_TRIVIA_MODES.has(nextMode) ? nextMode : '');
    setIsSolo(playSolo);
    if (!playSolo) {
      const joiningGame = roomGameForMode(nextMode);
      setLateJoin(roomPlayers.some((player) => player.addr !== session.selfAddr)
        && joiningGame.phase === 'active' ? { mode: nextMode, round: joiningGame.round } : null);
      setDismissedRoomTrivia(game.triviaActiva || '');
      setMode(nextMode);
      if (ROOM_TRIVIA_MODES.has(nextMode)) {
        shareRoomTrivia(nextMode);
        if (joiningGame.phase === 'idle' || joiningGame.round === 0) {
          window.setTimeout(forceTriviaRestart, 100);
        }
      }
      return;
    }
    setMode(nextMode);

    if (nextMode === 'order') {
      const questionId = pickSoloQuestion(ORDER_QUESTION_BANK.length, soloOrderGame.questionId, orderGame.questionId);
      dispatchSoloOrder(soloPayload({ type: 'orderStartRound', round: soloOrderGame.round + 1, questionId }));
    } else if (nextMode === 'written') {
      dispatchSoloWritten(soloPayload({ type: 'writtenStartRound', round: soloWrittenGame.round + 1, questionId: pickWrittenQuestionAvoidingRecent(soloWrittenGame.recentConceptIds, soloWrittenGame.questionId), questionPolicy: 'avoid-recent-v1' }));
    } else if (nextMode === 'word') {
      const questionId = pickSoloQuestion(WORD_QUESTION_BANK.length, soloWordGame.questionId, wordGame.questionId);
      dispatchSoloWord(soloPayload({ type: 'wordStartRound', round: soloWordGame.round + 1, questionId }));
    } else {
      dispatchSolo(soloPayload({ type: 'startRound', round: soloGame.round + 1, questionId: pickSoloQuestion(QUESTION_BANK.length, soloGame.questionId, game.questionId) }));
    }
  }

  function startSoloFromDialog(selectedMode = pendingGame) {
    setHasChosenEntryGame(true);
    try { window.sessionStorage.setItem('enTrivia', 'si'); } catch { /* Navigation still works for this page session. */ }
    explicitSoloRef.current = true;
    const chosenMode = selectedMode;
    if (!['written', 'word', 'order', 'choice', 'simon', 'stop', 'poker', 'billiards', 'domino'].includes(chosenMode)) return;

    setPendingGame('');
    setLeaderboardOpen(false);
    setPlayersOpen(false);
    setProfilePlayer(null);
    setSpectatorMode(false);
    setLateJoin(null);
    setIsSolo(true);
    setMode(chosenMode);
    if (chosenMode === 'simon' || chosenMode === 'poker' || chosenMode === 'billiards' || chosenMode === 'domino') return;
    if (chosenMode === 'stop') {
      setStopDraft({});
      dispatchStopSolo({ type: 'soloStopReset' });
      dispatchStopSolo({
        type: 'soloStopJoin',
        addr: session.selfAddr || localIdentity,
        name: nameFor(session.selfAddr || localIdentity, session.selfName || entryNameDraft || 'Jugador'),
      });
      return;
    }

    // Render the selected solo screen first, then start its local round.
    const startLocalRound = () => {
      if (chosenMode === 'written') {
        dispatchSoloWritten(soloPayload({ type: 'writtenStartRound', round: soloWrittenGame.round + 1, questionId: pickWrittenQuestionAvoidingRecent(soloWrittenGame.recentConceptIds, soloWrittenGame.questionId), questionPolicy: 'avoid-recent-v1' }));
      } else if (chosenMode === 'word') {
        const questionId = pickSoloQuestion(WORD_QUESTION_BANK.length, soloWordGame.questionId, wordGame.questionId);
        dispatchSoloWord(soloPayload({ type: 'wordStartRound', round: soloWordGame.round + 1, questionId }));
      } else if (chosenMode === 'order') {
        const questionId = pickSoloQuestion(ORDER_QUESTION_BANK.length, soloOrderGame.questionId, orderGame.questionId);
        dispatchSoloOrder(soloPayload({ type: 'orderStartRound', round: soloOrderGame.round + 1, questionId }));
      } else {
        dispatchSolo(soloPayload({ type: 'startRound', round: soloGame.round + 1, questionId: pickSoloQuestion(QUESTION_BANK.length, soloGame.questionId, game.questionId) }));
      }
    };

    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(startLocalRound);
    else setTimeout(startLocalRound, 0);
  }

  function unirseAPartidaExistente() {
    if (offlineLocalSession) {
      setOfflineModeNotice('Esta sesión es solo local. Inicia sesión con conexión para entrar a una sala compartida.');
      return;
    }
    const selectedMode = pendingGame;
    if (!selectedMode) return;
    try { window.sessionStorage.setItem(SESSION_GAME_MODE_KEY, 'multiplayer'); } catch { /* Multiplayer still works for this view. */ }
    const sharedMode = activeSharedTriviaMode();
    // Rejoin the selected game's shared state; never replace Simon or Written
    // with another locally remembered mode.
    explicitSoloRef.current = false;
    openGame(sharedMode === selectedMode && sharedMode !== dismissedRoomTrivia ? sharedMode : selectedMode, false);
  }

  function crearPartidaLocal() {
    const selectedMode = pendingGame;
    if (!selectedMode) return;
    try { window.sessionStorage.setItem(SESSION_GAME_MODE_KEY, 'solo'); } catch { /* The local choice still applies for this view. */ }
    explicitSoloRef.current = true;
    startSoloFromDialog(selectedMode);
  }

  function sendWordAnswer(event) {
    if (event) event.preventDefault();
    if (lateJoinActive || renderMode !== 'word' || currentGame.phase !== 'active') return;
    const answer = wordDraft.trim().slice(0, 120);
    if (!answer) return;
    const name = nameFor(session.selfAddr, session.selfName || 'Jugador');
    if (renderIsSolo) {
      dispatchSoloWord(soloPayload({ type: 'wordAnswer', round: currentGame.round, answer, name }));
      setWordDraft('');
      setWordMessage('');
      return;
    }
    try {
      session.send({ type: 'wordAnswer', round: wordGame.round, answer, name });
      setWordDraft('');
      setWordMessage('');
    } catch {
      setWordMessage('Espera un momento antes de volver a responder.');
    }
  }

  function sendOrderAnswer(event) {
    if (event) event.preventDefault();
    if (lateJoinActive || renderMode !== 'order' || currentGame.phase !== 'active') return;
    const answer = orderDraft.trim().slice(0, 120);
    if (!answer) return;
    const name = nameFor(session.selfAddr, session.selfName || 'Jugador');
    if (renderIsSolo) {
      dispatchSoloOrder(soloPayload({ type: 'orderAnswer', round: currentGame.round, answer, name }));
      setOrderDraft('');
      setOrderMessage('');
      return;
    }
    try {
      session.send({ type: 'orderAnswer', round: orderGame.round, answer, name });
      setOrderDraft('');
      setOrderMessage('');
    } catch {
      setOrderMessage('Espera un momento antes de volver a responder.');
    }
  }

  function passSoloQuestion() {
    if (!renderIsSolo) return;
    if (renderMode === 'written') {
      const questionId = pickWrittenQuestionAvoidingRecent(soloWrittenGame.recentConceptIds, soloWrittenGame.questionId);
      dispatchSoloWritten(soloPayload({ type: 'soloSkip', questionId, trackWrittenConcept: true }));
    } else if (renderMode === 'word') {
      const questionId = pickSoloQuestion(WORD_QUESTION_BANK.length, soloWordGame.questionId, wordGame.questionId);
      dispatchSoloWord(soloPayload({ type: 'soloSkip', questionId }));
    } else if (renderMode === 'order') {
      const questionId = pickSoloQuestion(ORDER_QUESTION_BANK.length, soloOrderGame.questionId, orderGame.questionId);
      dispatchSoloOrder(soloPayload({ type: 'soloSkip', questionId }));
    } else if (renderMode === 'choice') {
      const questionId = pickSoloQuestion(QUESTION_BANK.length, soloGame.questionId, game.questionId);
      dispatchSolo(soloPayload({ type: 'soloSkip', questionId }));
    }
  }

  function applyStopLocally(payload) {
    const sender = session.selfAddr || localIdentity;
    if (!stopOfflineAddrRef.current) stopOfflineAddrRef.current = sender;
    const next = stopReducer(stopOfflineForRoom || stopBaseGame, {
      ...payload, roomId: selectedStopRoomId, _from: sender, _ts: Date.now(),
    });
    // Apply immediately and persist the offline copy before attempting a shared send.
    setStopOfflineGame(next);
    if (hasStopSnapshot(next)) {
      try { window.localStorage.setItem(STOP_STORAGE_KEY, JSON.stringify(next)); } catch { /* Keep the in-memory game playable. */ }
      setStopBackup(next);
    }
  }

  function applySoloStop(payload) {
    dispatchStopSolo({ ...payload, _from: session.selfAddr || localIdentity, _ts: Date.now() });
  }

  function sendStopUpdate(payload) {
    // All players in this WebXDC conversation use the same fixed STOP room key.
    // STOP interactions are already applied locally; a missing identity must not undo them.
    try { session.send({ ...payload, roomId: selectedStopRoomId }); } catch { /* The queued retry path will share it when possible. */ }
  }

  function selectNumberedRoom(roomNumber) {
    const currentRoomNumber = roomSelections[renderMode] || 1;
    if (currentRoomNumber === roomNumber) return;
    leaveCurrentRoomBeforeNavigation();
    setRoomSelections((current) => ({ ...current, [renderMode]: roomNumber }));
  }

  function joinStopGame() {
    if (stopIsPlayer) return;
    if (stopIsQueued) {
      sendStopUpdate({ type: 'stopQueueLeave' });
      setStopNotice('Saliste de la cola de STOP.');
      return;
    }
    const name = nameFor(localIdentity, session.selfName || entryNameDraft || 'Jugador');
    if (renderIsSolo) {
      applySoloStop({ type: 'soloStopJoin', addr: session.selfAddr || localIdentity, name });
      setStopNotice('Te uniste a tu partida local.');
      return;
    }
    setStopNotice(session.selfAddr ? 'Solicitando entrada a la sala…' : 'Esperando conexión para entrar a la sala…');
    sendStopUpdate({ type: 'stopJoin', name });
  }

  function leaveStopGame() {
    if (stopIsQueued) {
      sendStopUpdate({ type: 'stopQueueLeave' });
      setStopNotice('Saliste de la cola de STOP.');
      return;
    }
    if (!stopIsPlayer || stopViewGame.phase === 'active') return;
    if (renderIsSolo) {
      applySoloStop({ type: 'soloStopLeave' });
      setStopNotice('Saliste de la partida local.');
      return;
    }
    setStopNotice('Solicitando salida de la partida…');
    sendStopUpdate({ type: 'stopLeave' });
  }

  function abandonStopGame() {
    if (!stopIsPlayer) return;
    if (renderIsSolo) {
      applySoloStop({ type: 'soloStopAbandon' });
      setStopNotice('Abandonaste la partida local.');
      return;
    }
    sendStopUpdate({ type: 'stopAbandon' });
    setStopNotice('Abandonaste la partida.');
  }

  function toggleStopCategory(category) {
    if (!stopIsPlayer || stopViewGame.phase === 'active') return;
    const selected = !stopViewGame.categories.includes(category);
    setStopNotice(selected ? `Actualizando ${category}…` : `Quitando ${category}…`);
    if (renderIsSolo) applySoloStop({ type: 'soloStopCategory', category });
    else sendStopUpdate({ type: 'stopCategory', category });
  }

  function startStopRound() {
    if (!stopCanStart) return;
    const nextRound = stopViewGame.phase === 'result' || stopViewGame.round === 0 ? 1 : stopViewGame.round + 1;
    const letter = renderIsSolo
      ? STOP_LETTERS[Math.floor(Math.random() * STOP_LETTERS.length)]
      : stopLetterForRound(selectedStopRoomId, nextRound);
    if (renderIsSolo) {
      applySoloStop({ type: 'soloStopStart', round: nextRound, letter });
      setStopNotice('¡Ronda local iniciada!');
      return;
    }
    const payload = { type: 'stopStart', round: nextRound, letter };
    setStopNotice('Iniciando la ronda compartida…');
    sendStopUpdate(payload);
  }

  function callStop() {
    if (!stopCanCall) return;
    if (renderIsSolo) {
      applySoloStop({ type: 'soloStopCall', round: stopViewGame.round, values: stopDraft });
      setStopNotice('Ronda local revisada.');
      return;
    }
    const payload = { type: 'stopCall', round: stopViewGame.round, values: stopDraft };
    setStopNotice('Enviando planillas y abriendo la revisión compartida…');
    sendStopUpdate(payload);
  }

  function sendStopVote(targetAddr, category, active, decision = 'reject') {
    if (renderIsSolo || !stopIsPlayer || stopViewGame.phase !== 'review') return;
    sendStopUpdate({
      type: 'stopVote', round: stopViewGame.round, targetAddr, category, active, decision,
    });
  }

  function markStopReviewed() {
    if (renderIsSolo || !stopCanMarkReviewed || stopViewGame.reviewed?.[stopSelfAddress]) return;
    sendStopUpdate({ type: 'stopReviewDone', round: stopViewGame.round });
    setStopNotice('Revisión marcada. La siguiente ronda empieza cuando todos hayan revisado.');
  }

  function renderStopQueuePanel() {
    const queue = stopViewGame.turnQueue || [];
    if (stopSoloActive || !queue.length) return null;
    return html`<div class="stop-turn-queue" aria-label="Cola de STOP">
      <strong>COLA PARA JUGAR · ${queue.length}</strong>
      <div>${queue.map((player, index) => html`<button type="button" class="profile-link" style=${nameStyleFor(player.addr)} title=${`Ver perfil de ${nameFor(player.addr, player.name)}`} onClick=${() => setProfilePlayer({ addr: player.addr, name: nameFor(player.addr, player.name) })} key=${player.addr}>${index + 1}. ${nameFor(player.addr, player.name)}${player.addr === stopSelfAddress ? ' · tú' : ''}</button>`)}</div>
    </div>`;
  }

  function renderStopQueueControls() {
    if (stopSoloActive || stopIsPlayer) return null;
    const canTakeSeatNow = !['active', 'review'].includes(stopViewGame.phase) && stopViewGame.players.length < 5;
    return html`<button type="button" class="stop-save-button stop-queue-button" onClick=${joinStopGame}>
      ${stopIsQueued ? 'SALIR DE LA COLA' : canTakeSeatNow ? 'UNIRME PARA JUGAR' : 'PEDIR TURNO PARA JUGAR'}
    </button>`;
  }

  function renderStopReviewPanel(reviewGame, expanded = false) {
    const players = Array.isArray(reviewGame.players) ? reviewGame.players : [];
    const categories = Array.isArray(reviewGame.categories) ? reviewGame.categories : [];
    const selfAddr = session.selfAddr || localIdentity;
    const pendingCategories = categories.filter((category) => players.some((player) => (
      player.addr !== selfAddr && stopAnswerNeedsReview(reviewGame, player.addr, category)
    )));
    return html`<section class=${`stop-review-box ${expanded ? 'stop-review-box-expanded' : ''}`} aria-label=${`Respuestas pendientes de revisión · letra ${reviewGame.letter}`}>
      <div class="stop-review-body">
        <div class="stop-review-list">
          ${pendingCategories.length ? pendingCategories.map((category) => html`
            <section class="stop-review-category-group" key=${category}>
              <header class="stop-review-category-heading"><strong>CATEGORÍA · ${category.toLocaleUpperCase('es')}</strong><span>${players.filter((player) => player.addr !== selfAddr && stopAnswerNeedsReview(reviewGame, player.addr, category)).length} por revisar</span></header>
              <div class="stop-review-category-answers">
                ${players.filter((player) => player.addr !== selfAddr && stopAnswerNeedsReview(reviewGame, player.addr, category)).map((player) => {
                  const answer = String(reviewGame.answers?.[player.addr]?.values?.[category] || '').trim().slice(0, 80);
                  const status = stopAnswerStatus(category, answer, reviewGame.letter);
                  const voteRecord = reviewGame.answerVotes?.[player.addr]?.[category];
                  const eligible = players.filter((other) => other.addr !== player.addr);
                  const matching = voteRecord?.answer === answer ? voteRecord : {};
                  const voters = [...new Set(matching.voters || [])].filter((voter) => eligible.some((other) => other.addr === voter));
                  const accepters = [...new Set(matching.accepters || [])].filter((voter) => eligible.some((other) => other.addr === voter));
                  const votesNeeded = Math.floor(eligible.length / 2) + 1;
                  const acceptedBySelf = accepters.includes(selfAddr);
                  const rejectedBySelf = voters.includes(selfAddr);
                  const isOwnAnswer = player.addr === selfAddr;
                  const canVote = stopIsPlayer && !isOwnAnswer && status === 'unknown' && eligible.length > 0 && reviewGame.phase === 'review';
                  const voteStatus = status === 'unknown'
                    ? `ACEPTAR ${accepters.length}/${votesNeeded} · CORREGIR ${voters.length}/${votesNeeded}`
                    : status === 'valid' ? 'VÁLIDA · ACEPTADA'
                      : status === 'wrong-letter' ? `NO EMPIEZA CON ${reviewGame.letter} · 0 PUNTOS`
                        : 'VACÍA · 0 PUNTOS';
                  return html`<div class=${`stop-review-row stop-review-row-${status} ${isOwnAnswer ? 'is-own-answer' : ''}`} key=${player.addr}>
                    <div class="stop-review-answer-copy">
                      <button type="button" class="profile-link" style=${nameStyleFor(player.addr)} title=${`Ver perfil de ${nameFor(player.addr, player.name)}`} onClick=${() => setProfilePlayer({ addr: player.addr, name: nameFor(player.addr, player.name) })}>${nameFor(player.addr, player.name)}${isOwnAnswer ? ' · TÚ' : ''}</button>
                      <strong>${answer || '—'}</strong>
                      <small class=${`stop-review-vote-status ${status === 'unknown' ? 'is-needs-review' : status === 'valid' ? 'is-auto-valid' : 'is-invalid-answer'}`}>${isOwnAnswer && status === 'unknown' ? 'TU RESPUESTA · NO SE VOTA' : status === 'unknown' ? `POR REVISAR · ${voteStatus}` : voteStatus}</small>
                    </div>
                    ${canVote ? html`<div class="stop-review-votes">
                      <button type="button" class=${`stop-vote-button is-accept-vote ${acceptedBySelf ? 'is-voted' : ''}`} aria-pressed=${acceptedBySelf}
                        onClick=${() => sendStopVote(player.addr, category, !acceptedBySelf, 'accept')}>${acceptedBySelf ? '✓ ACEPTADA' : 'ACEPTAR'}</button>
                      <button type="button" class=${`stop-vote-button is-reject-vote ${rejectedBySelf ? 'is-voted' : ''}`} aria-pressed=${rejectedBySelf}
                        onClick=${() => sendStopVote(player.addr, category, !rejectedBySelf, 'reject')}>${rejectedBySelf ? '✕ RECHAZADA' : 'RECHAZAR'}</button>
                      <div class="stop-review-voter-list" aria-label="Votos de los jugadores">
                        ${eligible.map((voter) => {
                          const decision = accepters.includes(voter.addr) ? 'ACEPTA' : voters.includes(voter.addr) ? 'RECHAZA' : 'PENDIENTE';
                          const voteClass = decision === 'ACEPTA' ? 'is-accept' : decision === 'RECHAZA' ? 'is-reject' : '';
                          return html`<span class=${voteClass} key=${voter.addr}><b>${nameFor(voter.addr, voter.name)}</b><em>${decision}</em></span>`;
                        })}
                      </div>
                    </div>` : status === 'unknown' && !isOwnAnswer ? html`<span class="stop-review-own-answer">SOLO JUEGAN LOS PARTICIPANTES</span>` : null}
                  </div>`;
                })}
              </div>
            </section>
          `) : html`<span class="stop-review-empty">No hay respuestas pendientes de revisión de otros jugadores.</span>`}
        </div>
      </div>
    </details>`;
  }

  function abandonSimonMatch() {
    if (!simonIsParticipant || ['lobby', 'complete'].includes(simonGame.phase)) return;
    try {
      session.send({ type: 'simonAbandon', roomId: selectedSimonRoomId, matchId: simonGame.matchId });
      setSimonNotice('Saliste de la partida. El otro jugador volvió a la cola.');
    } catch {
      setSimonNotice('No se pudo abandonar la partida. Inténtalo de nuevo en un momento.');
    }
  }

  function requestSimonTurn() {
    if (!simonCanQueue) return;
    try {
      session.send({ type: 'simonQueueJoin', name: nameFor(session.selfAddr, session.selfName || 'Jugador'), roomId: selectedSimonRoomId });
      setSimonNotice('Solicitud añadida a la cola.');
    } catch {
      setSimonNotice('Espera un momento antes de volver a pedir turno.');
    }
  }

  function leaveSimonQueue() {
    if (!simonSelfQueued) return;
    try {
      session.send({ type: 'simonQueueLeave', roomId: selectedSimonRoomId });
      setSimonNotice('Saliste de la cola.');
    } catch {
      setSimonNotice('Espera un momento antes de volver a salir de la cola.');
    }
  }

  function yieldSimonSeat() {
    if (simonGame.phase !== 'complete' || simonGame.champion !== session.selfAddr) return;
    try {
      session.send({ type: 'simonYieldSeat', roomId: selectedSimonRoomId, matchId: simonGame.matchId });
    } catch {
      setSimonNotice('No se pudo dejar la silla; espera un momento e inténtalo de nuevo.');
    }
  }

  function startSimonMatch() {
    if (!simonCanStart || simonPendingAction) return;
    const players = simonQueue.slice(0, 2).map((player) => ({
      addr: player.addr,
      name: nameFor(player.addr, player.name || 'Jugador'),
    }));
    const matchId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
    const payload = { type: 'simonStart', roomId: selectedSimonRoomId, matchId, players, rulesVersion: 3 };
    setSimonPendingAction({ type: 'simonStart', roomId: selectedSimonRoomId, matchId, payload });
    setSimonNotice('Iniciando la partida…');
  }

  function rollSimonDie() {
    if (!simonCanRoll || simonPendingAction) return;
    const payload = { type: 'simonRoll', roomId: selectedSimonRoomId, matchId: simonGame.matchId, value: Math.floor(Math.random() * 6) + 1 };
    setSimonPendingAction({ type: 'simonRoll', roomId: selectedSimonRoomId, matchId: simonGame.matchId, phase: simonGame.phase, payload });
    setSimonNotice('Enviando tu dado…');
  }

  function chooseSimonMode(modeName) {
    if (!simonCanChooseMode || simonPendingAction || !SIMON_MODE_ITEMS[modeName]) return;
    const items = SIMON_MODE_ITEMS[modeName];
    const payload = {
      type: 'simonChooseMode', roomId: selectedSimonRoomId, matchId: simonGame.matchId, mode: modeName,
      sequence: [],
    };
    setSimonPendingAction({ type: 'simonChooseMode', roomId: selectedSimonRoomId, matchId: simonGame.matchId, payload });
    setSimonNotice('Enviando la modalidad elegida…');
  }

  function clickSimonColor(color) {
    if (!simonCanAnswer || !SIMON_MODE_ITEMS[simonGame.mode]?.includes(color)) return;
    const answer = [...simonInput, color];
    const chainRules = Number(simonGame.rulesVersion) >= 2;
    const isNewKey = chainRules && answer.length > simonGame.sequence.length;
    const correct = isNewKey || simonGame.sequence[answer.length - 1] === color;
    try {
      session.realtime.send({
        type: 'simonInputPreview', roomId: selectedSimonRoomId,
        matchId: simonGame.matchId, round: simonGame.round,
        index: answer.length - 1, value: color,
      });
    } catch { /* Shared turn updates remain authoritative if realtime is unavailable. */ }
    const flashId = {};
    setSimonFlash({ id: flashId, color, result: correct ? 'correct' : 'incorrect' });
    setTimeout(() => setSimonFlash((current) => current?.id === flashId ? null : current), correct ? 550 : 1_400);
    setSimonInput(answer);
    const completedInput = chainRules
      ? answer.length === simonGame.sequence.length + 1
      : answer.length === simonGame.sequence.length;
    if (!correct || completedInput) {
      try {
        session.send({ type: 'simonSubmit', roomId: selectedSimonRoomId, matchId: simonGame.matchId, round: simonGame.round, answer });
      } catch {
        setSimonNotice('No se pudo enviar la jugada; espera un momento y vuelve a intentarlo.');
      }
    }
  }

  function renderSimonRoomList(idPrefix) {
    return html`<div class="simon-room-widget">
      <button class="leaderboard-toggle simon-room-toggle" type="button" aria-expanded=${playersOpen} aria-controls=${`${idPrefix}-room-popover`} onClick=${() => setPlayersOpen((open) => !open)}>
        <span>EN SALA</span><strong>${roomPlayers.length}</strong><span class=${`leaderboard-chevron ${playersOpen ? 'is-open' : ''}`} aria-hidden="true">⌄</span>
      </button>
      <section class="leaderboard-popover simon-room-popover" id=${`${idPrefix}-room-popover`} role="region" aria-label="Jugadores en sala" hidden=${!playersOpen}>
        <div class="score-heading"><span>JUGADORES EN SALA</span><span class="score-heading-icon">♟</span></div>
        <div class="score-list">
          ${roomPlayers.length ? roomPlayers.map((player, index) => html`
            <div class="score-row room-player-row" key=${player.addr}>
              <span class="rank-number">${index + 1}</span>
              <button type="button" class="score-name profile-link" style=${nameStyleFor(player.addr)} onClick=${() => setProfilePlayer({ addr: player.addr, name: nameFor(player.addr, player.name || 'Jugador') })}>${nameFor(player.addr, player.name || 'Jugador')}${player.addr === session.selfAddr ? ' · tú' : ''}</button>
            </div>
          `) : html`<div class="empty-score">Aún no hay jugadores en la sala.</div>`}
        </div>
      </section>
    </div>`;
  }

  function renderSimonLeaderboard(idPrefix) {
    return html`<div class="simon-gold-widget">
      <button class="leaderboard-toggle simon-gold-toggle" type="button" aria-expanded=${leaderboardOpen} aria-controls=${`${idPrefix}-gold-popover`} onClick=${() => setLeaderboardOpen((open) => !open)}>
        <span>TOP 10 PUNTOS</span><span class=${`leaderboard-chevron ${leaderboardOpen ? 'is-open' : ''}`} aria-hidden="true">⌄</span>
      </button>
      <section class="leaderboard-popover simon-gold-popover" id=${`${idPrefix}-gold-popover`} role="region" aria-label="Top 10 de puntos acumulados" hidden=${!leaderboardOpen}>
        <div class="score-heading"><span>TOP 10 · PUNTOS ACUMULADOS</span><span class="score-heading-icon">◆</span></div>
        <div class="score-list">
          ${simonPointLeaders.length ? simonPointLeaders.slice(0, 10).map(([address, totals], index) => html`
            <div class=${`score-row ${address === session.selfAddr ? 'is-self' : ''}`} key=${address}>
              <span class="rank-number">${index + 1}</span>
              <button type="button" class="score-name profile-link" style=${nameStyleFor(address)} title=${`Ver perfil de ${nameFor(address, totals.name || simonGame.scores?.[address]?.name || 'Jugador')}`} onClick=${() => setProfilePlayer({ addr: address, name: nameFor(address, totals.name || simonGame.scores?.[address]?.name || 'Jugador') })}>${nameFor(address, totals.name || simonGame.scores?.[address]?.name || 'Jugador')}${address === session.selfAddr ? ' · tú' : ''}</button>
              <strong class="score-points">${Number(totals.points) || 0}<small> pts</small></strong>
            </div>
          `) : html`<div class="empty-score">Todavía no hay puntos acumulados en Simón dice.</div>`}
        </div>
        <div class="score-footnote">Puntos acumulados sumando las cinco salas de Simón dice.</div>
      </section>
    </div>`;
  }

  function renderScores(limit, compact = false) {
    if (!scores.length) return html`<div class=${compact ? 'empty-score compact-empty' : 'empty-score'}>Aún no hay puntos. ¡Acierta primero!</div>`;
    return scores.slice(0, limit).map(([address, score], index) => html`
      <div class=${`score-row ${address === session.selfAddr ? 'is-self' : ''}`} key=${address}>
        <span class="rank-number">${index + 1}</span>
        <button type="button" class="score-name profile-link" style=${nameStyleFor(address)} title=${`Ver perfil de ${nameFor(address, score.name)}`} onClick=${() => setProfilePlayer({ addr: address, name: nameFor(address, score.name) })}>${nameFor(address, score.name)}${address === session.selfAddr ? ' · tú' : ''}</button>
        <strong class="score-points">${score.points}<small> pts</small></strong>
      </div>
    `);
  }

  useEffect(() => {
    if (!renderOfflineWritten || !['resolved', 'timeout'].includes(fallbackWrittenGame.phase)) return undefined;
    const nextRound = fallbackWrittenGame.round + 1;
    const timer = setTimeout(() => {
      dispatchFallbackWritten(soloPayload({
        type: 'writtenStartRound',
        round: nextRound,
        questionId: pickWrittenQuestionAvoidingRecent(fallbackWrittenGame.recentConceptIds, fallbackWrittenGame.questionId),
        questionPolicy: 'avoid-recent-v1',
      }));
    }, 5_000);
    return () => clearTimeout(timer);
  }, [renderOfflineWritten, fallbackWrittenGame.phase, fallbackWrittenGame.round, fallbackWrittenGame.questionId]);

  useEffect(() => {
    if (renderIsSolo || renderMode !== 'written' || !['resolved', 'timeout'].includes(writtenGame.phase)) return undefined;
    const hasRealtime = typeof window.webxdc?.joinRealtimeChannel === 'function';
    const nextRound = writtenGame.round + 1;
    const previousQuestionId = writtenGame.questionId;
    const timer = setTimeout(() => {
      const latestGame = writtenGameRef.current;
      const stillOnline = hasRealtime
        ? Object.keys(writtenPresenceRef.current).length
        : (latestGame.players || []).length;
      if (stillOnline < 1 || !['resolved', 'timeout'].includes(latestGame.phase)
        || latestGame.round !== nextRound - 1) return;
      try {
        session.send({ type: 'writtenStartRound', roomId: WRITTEN_ROOM_ID, round: nextRound,
          questionId: pickWrittenQuestionAvoidingRecent(writtenGame.recentConceptIds, previousQuestionId),
          questionPolicy: 'avoid-recent-v1' });
      } catch { /* Any connected player may propose; the shared reducer accepts one start. */ }
    }, 5_000);
    return () => clearTimeout(timer);
  }, [renderIsSolo, renderMode, writtenGame.phase, writtenGame.round, writtenGame.questionId]);

  useEffect(() => {
    if (renderIsSolo || !ROOM_TRIVIA_MODES.has(renderMode) || renderMode === 'written'
      || !['resolved', 'timeout'].includes(currentGame.phase)) return undefined;
    const nextRound = currentGame.round + 1;
    const previousQuestionId = currentGame.questionId;
    const gameMode = renderMode;
    const timer = setTimeout(() => {
      const payload = gameMode === 'written'
        ? { type: 'writtenStartRound', roomId: WRITTEN_ROOM_ID, round: nextRound, questionId: pickWrittenQuestionAvoidingRecent(writtenGame.recentConceptIds, previousQuestionId), questionPolicy: 'avoid-recent-v1' }
        : gameMode === 'word'
          ? { type: 'wordStartRound', round: nextRound, questionId: deterministicSharedQuestionId(nextRound, previousQuestionId, WORD_QUESTION_BANK.length, 101) }
          : gameMode === 'order'
            ? { type: 'orderStartRound', round: nextRound, questionId: deterministicSharedQuestionId(nextRound, previousQuestionId, ORDER_QUESTION_BANK.length, 211) }
            : { type: 'startRound', round: nextRound, questionId: deterministicChoiceQuestionId(nextRound, previousQuestionId) };
      try { session.send(payload); }
      catch { /* Todos los clientes pueden proponer la siguiente ronda; el reducer acepta una sola. */ }
    }, 5_000);
    return () => clearTimeout(timer);
  }, [renderIsSolo, renderMode, currentGame.phase, currentGame.round, currentGame.questionId]);

  const trialRegistrations = Object.values(goldPure.trialRegistrations || {})
    .filter((entry) => entry?.profileId)
    .sort((a, b) => compareText(String(a.name || ''), String(b.name || '')) || compareText(a.profileId, b.profileId));
  const trialRegistrationCount = trialRegistrations.length;

  useEffect(() => {
    const addr = session.selfAddr || localIdentity;
    const signature = `${addr}:${mode}:${hasEntered}`;
    if (!hasEntered || mode !== 'home' || !localSoundId || entrySoundPlayedRef.current === signature) return;
    entrySoundPlayedRef.current = signature;
    playCosmeticSound(localSoundId);
  }, [hasEntered, mode, session.selfAddr, localIdentity, localSoundId]);

  return html`
    <main class=${(renderMode === 'home' ? 'game-shell game-shell-hub' : `game-shell ${renderIsSolo ? 'game-shell-solo' : ''}`) + (lightTheme ? ' theme-light' : '')} style=${roomAccentColor ? { '--color-trivia-accent': roomAccentColor, '--color-trivia-accent-ink': '#10151f', '--room-accent-color': roomAccentColor } : {}}>
      ${renderMode === 'home' && html`
        <section class="quiz-hub" aria-label="Selecciona una trivia">
          <div class="holiday-lights" aria-hidden="true" hidden=${!holidayLightsOn}>
            ${['top', 'right', 'bottom', 'left'].map((side, sideIndex) => html`
              <div class=${`holiday-light-rail holiday-light-rail-${side}`}>
                ${Array.from({ length: sideIndex % 2 ? 14 : 28 }, (_, index) => html`<span class="holiday-bulb" key=${index}></span>`)}
              </div>
            `)}
          </div>
          <header class="hub-topbar">
            <button class=${`my-profile-button hub-profile-button ${isAdminIdentity ? EFECTOS_RESTRINGIDOS.marcoLucesAdmin.id : ''} ${localEquipped.frame || ''}`} style=${{ '--profile-color': profileColorFor(localIdentity) || 'var(--color-trivia-accent)' }} type="button" aria-label="Mi perfil" title="Mi perfil" onClick=${() => setProfilePlayer({ addr: localIdentity, name: nameFor(localIdentity, session.selfName) })}>${avatarFor(localIdentity, session.selfName)}</button>
            <details class="hub-guide">
              <summary aria-label="Abrir guía y glosario de la app" title="Guía de botones y juegos"><span aria-hidden="true">?</span><strong>GUÍA</strong></summary>
              <div class="hub-guide-panel" role="region" aria-label="Guía y glosario de la app">
                <button type="button" class="hub-guide-close" aria-label="Cerrar guía" title="Cerrar guía" onClick=${(event) => { const details = event.currentTarget.closest('details'); if (details) details.open = false; }}>×</button>
                <section class="hub-guide-section">
                  <h2>INICIO Y SALA</h2>
                  <dl>
                    <div><dt>Avatar / inicial</dt><dd>Abre tu perfil: color, efectos, objetos, monedas e insignias.</dd></div>
                    <div><dt>Frase del centro</dt><dd>Muestra el mensaje compartido de la sala.</dd></div>
                    <div><dt>☾ / ☀</dt><dd>Cambia entre tema oscuro y claro.</dd></div>
                    <div><dt>🎄</dt><dd>Enciende o apaga las luces decorativas.</dd></div>
                    <div><dt>♫</dt><dd>Activa o apaga la música de la sala de espera.</dd></div>
                    <div><dt>↻</dt><dd>Actualiza la app; los datos compartidos se recuperan de la sala.</dd></div>
                    <div><dt>Chat de la sala</dt><dd>Abre el chat compartido. Puedes escribir y enviar stickers que tengas.</dd></div>
                    <div><dt>EN SALA</dt><dd>Consulta quiénes están conectados en la sala de espera.</dd></div>
                    <div><dt>TOP 10 · SUPER ORO</dt><dd>Usuarios que han alcanzado 100.000 puntos para insignias y cuántas veces lo han logrado.</dd></div>
                    <div><dt>TIENDA VIP</dt><dd>Compra o regala artículos usando tus puntos; los artículos adquiridos aparecen en tu perfil.</dd></div>
                    <div><dt>Opiniones y/o sugerencias</dt><dd>Vota por la app o envía una sugerencia para la admin.</dd></div>
                    <div><dt>Sobre la app</dt><dd>Mira la información de la app: creadora, concepto y fecha de creación.</dd></div>
                    <div><dt>CERRAR SESIÓN</dt><dd>Cierra tu sesión en este dispositivo; no borra los resultados de la sala.</dd></div>
                  </dl>
                </section>
                <section class="hub-guide-section">
                  <h2>JUEGOS</h2>
                  <dl>
                    <div><dt>Trivia escrita</dt><dd>Escribe una respuesta; la primera correcta gana puntos. También tiene modo local.</dd></div>
                    <div><dt>Trivia de opciones</dt><dd>Elige una de cuatro respuestas; el primer acierto gana puntos.</dd></div>
                    <div><dt>Adivina la palabra</dt><dd>Relaciona las tres imágenes y escribe la palabra.</dd></div>
                    <div><dt>Ordena la palabra</dt><dd>Descifra y escribe la palabra usando las letras mezcladas.</dd></div>
                    <div><dt>Simón dice</dt><dd>Juego de memoria: en sala, pide turno para el duelo de dos jugadores; también puedes practicar solo.</dd></div>
                    <div><dt>STOP</dt><dd>Elige categorías y completa respuestas que empiecen con la letra de la ronda.</dd></div>
                    <div><dt>Póker</dt><dd>Únete a una mesa, apuesta puntos y compara tus cartas con las de los demás.</dd></div>
                    <div><dt>Billar</dt><dd>Elige equipo, apunta y mete tus bolas antes de intentar la negra.</dd></div>
                    <div><dt>Dominó</dt><dd>Juega uno contra uno, en equipos o en modo solitario contra la máquina. Coloca fichas que coincidan con los extremos.</dd></div>
                    <div><dt>Un Chin de Radio</dt><dd>Pide canciones, conversa, escucha la emisión y participa en concursos.</dd></div>
                  </dl>
                </section>
                <section class="hub-guide-section">
                  <h2>CONTROLES DENTRO DE LOS JUEGOS</h2>
                  <dl>
                    <div><dt>JUGAR MULTIJUGADOR / JUGAR SOLO</dt><dd>Entra a la sala compartida o inicia una práctica local. En algunos juegos también puedes mirar como espectador.</dd></div>
                    <div><dt>SALIR</dt><dd>Vuelve a elegir un juego; no es lo mismo que cerrar sesión.</dd></div>
                    <div><dt>SALA 1–5</dt><dd>Cambia entre salas numeradas cuando el juego ofrece varias. Las salas ocupadas se marcan en rojo; si hay jugadores sentados pero quedan puestos libres, el número aparece parcialmente rojo.</dd></div>
                    <div><dt>¿Cómo se juega?</dt><dd>Despliega las reglas y los controles del juego actual.</dd></div>
                    <div><dt>EN SALA / TOP 10</dt><dd>Abre la lista de participantes o la clasificación del juego.</dd></div>
                    <div><dt>Pasar pregunta</dt><dd>En modo local, deja la pregunta actual y continúa con otra.</dd></div>
                    <div><dt>STOP · Guardar · Votar</dt><dd>En STOP, guarda tus respuestas; durante la revisión, marca una respuesta que consideres no válida para proponer que se anule.</dd></div>
                    <div><dt>Pedir turno / cola</dt><dd>En Simón dice, Póker, Dominó, STOP y Billar, solicita un puesto o retírate de la espera.</dd></div>
                    <div><dt>Radio: PEDIR / ESCUCHAR / DAME VOZ</dt><dd>Pide una canción con el formato “pido [tema] de [artista]” (sin comas), activa ESCUCHAR RADIO o solicita permiso para hablar.</dd></div>
                    <div><dt>Radio OFF / RADIO ON</dt><dd>OFF indica que nadie está emitiendo. El admin o un DJ asignado activa ON AIR para pasar a RADIO ON; entrar a la sala por sí solo no inicia la emisión.</dd></div>
                    <div><dt>Escuchar Radio entre salas</dt><dd>Si dejas ESCUCHAR RADIO activado, puedes seguir oyendo al cambiar de sala. Usa el control flotante para dejar de escuchar cuando quieras.</dd></div>
                    <div><dt>Chat de Radio</dt><dd>Los mensajes se conservan cuando sales y vuelves a Radio. Solo se ocultan los mensajes anteriores a tu inicio de sesión. El botón A+ aumenta el tamaño de letra y vuelve al tamaño normal al completar el ciclo.</dd></div>
                    <div><dt>Efectos para toda la sala</dt><dd>El admin y los DJs asignados pueden activar risas, aplausos y otros efectos; las personas conectadas a Radio ven la animación y pueden oír el sonido.</dd></div>
                    <div><dt>Etiquetar usuarios y escribir al admin</dt><dd>En el chat de Radio, escribe @ y el nick para etiquetar a alguien. Para enviar un mensaje directo al admin, abre tu perfil y escribe @admin seguido del mensaje. Ese mensaje queda en el registro compartido de la sala; no es privado ni cifrado.</dd></div>
                    <div><dt>Radio: concursos</dt><dd>Responde a la pregunta; gana el primer acierto. El premio publicado (puntos o artículo) se entrega automáticamente al perfil del usuario. El aviso emergente del resultado permanece 5 segundos.</dd></div>
                    <div><dt>Cafecito</dt><dd>Enlace externo a PayPal, por si quieres dar apoyo a la admin.</dd></div>
                  </dl>
                </section>
              </div>
            </details>
            <section class=${`hub-announcement ${hubAnnouncementEditorOpen && isAppAdmin ? 'is-editing' : ''}`} aria-label="Frase de la sala">
              ${hubAnnouncementEditorOpen && isAppAdmin ? html`
                <form class="hub-announcement-form" onSubmit=${submitHubAnnouncement}>
                  <textarea maxlength="280" rows="2" value=${hubAnnouncementDraft} aria-label="Editar frase para todos los usuarios" placeholder="Escribe una frase para la sala…" onInput=${(event) => setHubAnnouncementDraft(event.currentTarget.value)}></textarea>
                  <div class="hub-announcement-actions">
                    <span role="status">${hubAnnouncementNotice}</span>
                    <button type="button" onClick=${() => { setHubAnnouncementEditorOpen(false); setHubAnnouncementNotice(''); }}>CANCELAR</button>
                    <button type="submit">GUARDAR</button>
                  </div>
                </form>
              ` : html`
                <p class="hub-announcement-message">${goldPure.hubAnnouncement?.text || ''}</p>
                ${isAppAdmin && html`<button class="hub-announcement-edit" type="button" aria-label="Editar frase de la sala" title="Editar frase" onClick=${() => { setHubAnnouncementDraft(goldPure.hubAnnouncement?.text || ''); setHubAnnouncementNotice(''); setHubAnnouncementEditorOpen(true); }}>✎</button>`}
              `}
            </section>
            <div class="hub-header-actions">
              ${isAdminIdentity && html`<button class="hub-name-button" type="button" aria-pressed=${adminUserPreview} onClick=${() => setAdminUserPreview((value) => !value)}>${adminUserPreview ? 'VOLVER A ADMIN' : 'VER COMO USUARIO'}</button>`}
              <button class="theme-toggle-button" type="button" aria-label=${lightTheme ? 'Cambiar a modo oscuro' : 'Cambiar a modo claro'} title=${lightTheme ? 'Cambiar a modo oscuro' : 'Cambiar a modo claro'} aria-pressed=${lightTheme} onClick=${() => setLightTheme((current) => !current)}>${lightTheme ? '☀' : '☾'}</button>
              <button class="holiday-tree-button" type="button" aria-label=${holidayLightsOn ? 'Apagar luces decorativas' : 'Encender luces decorativas'} title=${holidayLightsOn ? 'Apagar luces decorativas' : 'Encender luces decorativas'} aria-pressed=${holidayLightsOn} onClick=${() => setHolidayLightsOn((current) => !current)}>🎄</button>
              <button class="holiday-toggle-button" type="button" aria-label=${holidayAudioMessage || (holidayMusicOn ? 'Apagar jingle navideño' : 'Encender jingle navideño')} title=${holidayAudioMessage || (holidayMusicOn ? 'Apagar jingle navideño' : 'Encender jingle navideño')} aria-pressed=${holidayMusicOn} onClick=${toggleHolidayMusic}>${holidayMusicOn ? '♫' : '♪'}</button>
              ${holidayAudioMessage && html`<span class="holiday-audio-status" role="status">${holidayAudioMessage}</span>`}
              <button class="hub-reload-button" type="button" aria-label="Actualizar página" title="Actualizar página" onClick=${refreshPage}>↻</button>
            </div>
          </header>
          ${offlineLocalSession && html`<div class="offline-mode-notice" role="status">${offlineModeNotice || 'Sesión local: solo puedes jugar en solitario. Las salas compartidas requieren iniciar sesión con conexión.'}</div>`}
          <div class="hub-grid">
            <button type="button" class="hub-card hub-card-written" onClick=${() => chooseGameFromHub('written')}>
              <span class="hub-card-icon" aria-hidden="true">✍️</span>
              <strong>TRIVIA ESCRITA</strong>
              <span class="hub-description">Escribe la respuesta antes que los demás.</span>
            </button>
            <button type="button" class="hub-card hub-card-choice" onClick=${() => chooseGameFromHub('choice')}>
              <span class="hub-card-icon" aria-hidden="true">✅</span>
              <strong>TRIVIA DE OPCIONES</strong>
              <span class="hub-description">Elige una de cuatro respuestas. Sin pistas.</span>
            </button>
            <button type="button" class="hub-card hub-card-word" onClick=${() => chooseGameFromHub('word')}>
              <span class="hub-card-icon" aria-hidden="true">🧩</span>
              <strong>ADIVINA LA PALABRA</strong>
              <span class="hub-description">Descifra tres imágenes y responde antes que los demás.</span>
            </button>
            <button type="button" class="hub-card hub-card-order" onClick=${() => chooseGameFromHub('order')}>
              <span class="hub-card-icon" aria-hidden="true">🔤</span>
              <strong>ORDENA LA PALABRA</strong>
              <span class="hub-description">Ordena las letras mezcladas antes de que se acabe el tiempo.</span>
            </button>
            <button type="button" class="hub-card hub-card-simon" onClick=${() => chooseGameFromHub('simon')}>
              <span class="hub-card-icon" aria-hidden="true">🎨</span>
              <strong>SIMÓN DICE</strong>
              <span class="hub-description">Duelo de memoria para dos jugadores: repite la secuencia de colores.</span>
            </button>
            <button type="button" class="hub-card hub-card-stop" onClick=${() => chooseGameFromHub('stop')}>
              <span class="hub-card-icon" aria-hidden="true">🛑</span>
              <strong>STOP</strong>
              <span class="hub-description">Hasta 5 jugadores · completa las categorías antes de que alguien diga STOP.</span>
            </button>
            <button type="button" class="hub-card hub-card-poker" onClick=${() => chooseGameFromHub('poker')}>
              <span class="hub-card-icon" aria-hidden="true">🃏</span>
              <strong>PÓKER</strong>
              <span class="hub-description">Hasta 4 jugadores · apuesta puntos y suma progreso para tus insignias.</span>
            </button>
            <button type="button" class="hub-card hub-card-billiards" onClick=${() => chooseGameFromHub('billiards')}>
              <span class="hub-card-icon" aria-hidden="true">🎱</span>
              <strong>BILLAR</strong>
              <span class="hub-description">Duelo de dos jugadores · mete tus siete bolas y luego la negra para ganar 100 puntos.</span>
            </button>
            <button type="button" class="hub-card hub-card-domino" onClick=${() => chooseGameFromHub('domino')}>
              <span class="hub-card-icon" aria-hidden="true">🁣</span>
              <strong>DOMINÓ</strong>
              <span class="hub-description">Duelo o equipos · capicúa +25, pase +30 · juega solo o mira.</span>
            </button>
            <button type="button" class="hub-card hub-card-radio" disabled=${offlineLocalSession} title=${offlineLocalSession ? 'Radio necesita una sala compartida; inicia sesión con conexión.' : 'Entrar a Un Chin de Radio'} onClick=${() => chooseGameFromHub('radio')}>
              <span class="hub-card-icon" aria-hidden="true">📻</span>
              <strong>UN CHIN DE RADIO</strong>
              <span class="hub-description">Pide canciones, pide voz y conversa con quienes están en sala.</span>
            </button>
          </div>
          ${renderMode === 'home' && html`
            <aside class="lobby-chat-widget" aria-label="Chat de la sala de espera">
              ${lobbyChatOpen ? html`
                <section class="lobby-chat-window" role="region" aria-label="Chat compartido de la sala de espera" style=${{ '--lobby-chat-font-size': `${[10, 12, 14, 16][lobbyChatFontStep]}px` }}>
                  <header class="lobby-chat-header">
                    <div><strong>CHAT DE LA SALA</strong><span>${(goldPure.lobbyChatMessages || []).length} mensajes recientes</span></div>
                    <div class="lobby-chat-header-actions">
                      <button type="button" class="lobby-chat-room-button" aria-expanded=${lobbyChatPlayersOpen} aria-controls="lobby-chat-room-popover" onClick=${() => setLobbyChatPlayersOpen((open) => !open)}>
                        <span>EN SALA</span><b>${roomPlayers.length}</b>
                      </button>
                      <button type="button" class="lobby-chat-collapse" aria-label="Plegar chat" title="Plegar chat" onClick=${() => { setLobbyChatOpen(false); setLobbyChatPlayersOpen(false); }}>⌄</button>
                    </div>
                    ${lobbyChatPlayersOpen && html`<section class="lobby-chat-room-popover" id="lobby-chat-room-popover" role="region" aria-label="Participantes en la sala de espera">
                      <strong>JUGADORES EN SALA · ${roomPlayers.length}</strong>
                      <div class="lobby-chat-room-list">
                        ${roomPlayers.length ? roomPlayers.map((player, index) => html`<span key=${player.addr}><b>${index + 1}.</b><button type="button" class="profile-link" style=${nameStyleFor(player.addr)} title=${`Ver perfil de ${nameFor(player.addr, player.name || 'Jugador')}`} onClick=${() => setProfilePlayer({ addr: player.addr, name: nameFor(player.addr, player.name || 'Jugador') })}>${nameFor(player.addr, player.name || 'Jugador')}${player.addr === session.selfAddr ? ' · tú' : ''}</button></span>`)
                          : html`<small>Aún no hay participantes en la sala.</small>`}
                      </div>
                    </section>`}
                  </header>
                  <div class="lobby-chat-messages" ref=${lobbyChatListRef} aria-live="polite" aria-relevant="additions">
                    ${(goldPure.lobbyChatMessages || []).length ? (goldPure.lobbyChatMessages || []).map((message) => html`
                      <article class=${`lobby-chat-message ${message.addr === localIdentity ? 'is-self' : ''}`} key=${message.id}>
                        <div><button type="button" class="profile-link" style=${nameStyleFor(message.addr)} title=${`Ver perfil de ${nameFor(message.addr, message.name)}`} onClick=${() => setProfilePlayer({ addr: message.addr, name: nameFor(message.addr, message.name) })}>${nameFor(message.addr, message.name)}</button><time>${message.at ? new Date(message.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}</time></div>
                        ${message.text && html`<p>${message.text}</p>`}
                        ${message.stickerId && html`<${StickerDisplay} stickerId=${message.stickerId} />`}
                      </article>
                    `) : html`<div class="lobby-chat-empty">Todavía no hay mensajes. ¡Saluda a la sala!</div>`}
                  </div>
                  <form class="lobby-chat-form" onSubmit=${submitLobbyChat}>
                    <input type="text" maxlength="280" autocomplete="off" value=${lobbyChatDraft} placeholder=${offlineLocalSession ? 'Chat disponible al iniciar sesión con conexión…' : needsEntry ? 'Regístrate para escribir…' : 'Escribe un mensaje…'} aria-label="Mensaje para el chat de la sala de espera" disabled=${needsEntry || offlineLocalSession} onInput=${(event) => { setLobbyChatDraft(event.currentTarget.value); setLobbyChatNotice(''); }} />
                    <div class="lobby-chat-send-stack">
                      <div class="lobby-chat-size-controls" role="group" aria-label="Tamaño de letra del chat">
                        <button type="button" class="lobby-chat-size-toggle" aria-label="Reducir tamaño de letra" title="Reducir tamaño de letra" disabled=${lobbyChatFontStep === 0} onClick=${() => setLobbyChatFontStep((step) => Math.max(0, step - 1))}>−</button>
                        <span class="lobby-chat-size-value" aria-live="polite">${[10, 12, 14, 16][lobbyChatFontStep]}px</span>
                        <button type="button" class="lobby-chat-size-toggle" aria-label="Aumentar tamaño de letra" title="Aumentar tamaño de letra" disabled=${lobbyChatFontStep === 3} onClick=${() => setLobbyChatFontStep((step) => Math.min(3, step + 1))}>+</button>
                      </div>
                      <button type="submit" disabled=${needsEntry || offlineLocalSession || !lobbyChatDraft.trim()}>ENVIAR</button>
                    </div>
                  </form>
                  ${!needsEntry && !offlineLocalSession && html`<${StickerPicker} inventory=${localInventory} onSelect=${sendLobbySticker} label="ENVIAR STICKER" />`}
                  <span class="lobby-chat-notice" role="status">${lobbyChatNotice || (offlineLocalSession ? 'El chat compartido requiere iniciar sesión con conexión.' : needsEntry ? 'Completa el registro para enviar mensajes.' : 'Chat compartido de la sala de espera.')}</span>
                </section>
              ` : html`
                <div class="lobby-chat-launch-row">
                  <button type="button" class="lobby-chat-launch" aria-expanded="false" onClick=${() => setLobbyChatOpen(true)}>
                    <span class="lobby-chat-launch-icon" aria-hidden="true">📱</span>
                    <span><strong>CHAT DE LA SALA</strong><small>${(goldPure.lobbyChatMessages || []).length ? `${(goldPure.lobbyChatMessages || []).length} mensajes` : 'Abre la conversación'}</small></span>
                    ${(goldPure.lobbyChatMessages || []).length > 0 && html`<b>${(goldPure.lobbyChatMessages || []).length}</b>`}
                  </button>
                  <button type="button" class="lobby-chat-room-button" aria-expanded=${lobbyChatPlayersOpen} aria-controls="lobby-chat-launch-room-popover" onClick=${() => setLobbyChatPlayersOpen((open) => !open)}>
                    <span>EN SALA</span><b>${roomPlayers.length}</b>
                  </button>
                  ${lobbyChatPlayersOpen && html`<section class="lobby-chat-room-popover lobby-chat-launch-room-popover" id="lobby-chat-launch-room-popover" role="region" aria-label="Participantes en la sala de espera">
                    <strong>JUGADORES EN SALA · ${roomPlayers.length}</strong>
                    <div class="lobby-chat-room-list">
                      ${roomPlayers.length ? roomPlayers.map((player, index) => html`<span key=${player.addr}><b>${index + 1}.</b><button type="button" class="profile-link" style=${nameStyleFor(player.addr)} title=${`Ver perfil de ${nameFor(player.addr, player.name || 'Jugador')}`} onClick=${() => setProfilePlayer({ addr: player.addr, name: nameFor(player.addr, player.name || 'Jugador') })}>${nameFor(player.addr, player.name || 'Jugador')}${player.addr === session.selfAddr ? ' · tú' : ''}</button></span>`)
                        : html`<small>Aún no hay participantes en la sala.</small>`}
                    </div>
                  </section>`}
                </div>
              `}
            </aside>
          `}
          <section class="hub-feedback" aria-label="Opinión sobre la app">
            <details class="hub-written-top" aria-label="Top 10 de usuarios que han alcanzado Super Oro">
              <summary class="hub-written-top-summary">
                <strong class="hub-written-top-title">TOP 10 · SUPER ORO</strong>
                <svg class="hub-written-top-trophy" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h10v3h4v3a5 5 0 0 1-4 4.87A6 6 0 0 1 13 17v2h4v2H7v-2h4v-2a6 6 0 0 1-4-3.13A5 5 0 0 1 3 9V6h4V3Zm-2 5v1a3 3 0 0 0 2.18 2.88A8.5 8.5 0 0 1 7 8H5Zm14 0h-2v0a8.5 8.5 0 0 0-.18 3.88A3 3 0 0 0 19 9V8Z"/></svg>
                <span class="hub-written-top-chevron" aria-hidden="true">⌄</span>
              </summary>
              <div class="hub-written-top-list" aria-live="polite">
                ${goldPureEntries.length ? goldPureEntries.map((entry, index) => html`
                  <span class="hub-written-top-entry" key=${entry.addr} title=${`${nameFor(entry.addr, entry.name)}: alcanzó Super Oro ${entry.count} ${entry.count === 1 ? 'vez' : 'veces'}`}>
                    <b>${index + 1}.</b><span>${nameFor(entry.addr, entry.name)}</span><strong>${entry.count} 🥇</strong>
                  </span>
                `) : html`<span class="hub-written-top-empty">Aún no hay usuarios con Super Oro</span>`}
              </div>
            </details>
            <div class="hub-store-area">
              ${isAppAdmin && html`<div class="hub-store-admin-row"><button class="admin-points-launch" type="button" aria-label="Dar puntos" title="Dar puntos a un perfil, incluido el tuyo" onClick=${() => { setAdminPointsTarget(session.selfAddr || ''); setAdminPointsAmount('100'); setAdminPointsNotice(''); setAdminPointsOpen(true); }}>🪙 <span>DAR PUNTOS</span></button></div>`}
              <div class="hub-store-row">
              <button class="hub-store-feature-button" type="button" onClick=${() => { setEconomyNotice(''); setStoreOpen(true); }}>
                <span class="hub-store-feature-icon" aria-hidden="true">🛍️</span>
                <span class="hub-store-feature-copy"><strong>TIENDA</strong><small>Comprar y regalar objetos</small></span>
                <span class="hub-store-feature-action">ABRIR →</span>
              </button>
              </div>
            </div>
            <div class="hub-rating-row" hidden=${isAppAdmin}>
              <strong>¿Te gusta la app?</strong>
              <div class="hub-rating-stars" role="group" aria-label="Votar por la app, de una a tres estrellas">
                ${[1, 2, 3].map((rating) => html`<button type="button" class=${`hub-rating-star ${(Number(goldPure.appFeedback?.ratings?.[localIdentity]) || 0) >= rating ? 'is-selected' : ''}`} aria-label=${`${rating} ${rating === 1 ? 'estrella' : 'estrellas'}`} aria-pressed=${Number(goldPure.appFeedback?.ratings?.[localIdentity]) === rating} onClick=${() => voteForApp(rating)} disabled=${isAdminIdentity && adminUserPreview} key=${rating}>★</button>`)}
              </div>
              <button type="button" class=${`hub-thumb-vote ${goldPure.appFeedback?.thumbs?.[localIdentity] ? 'is-selected' : ''}`} aria-label=${goldPure.appFeedback?.thumbs?.[localIdentity] ? 'Retirar voto de apoyo' : 'Apoyar la app sin votar con estrellas'} aria-pressed=${!!goldPure.appFeedback?.thumbs?.[localIdentity]} disabled=${!!goldPure.appFeedback?.ratings?.[localIdentity]} onClick=${voteWithThumb}>👍</button>
              <span class="hub-rating-count">${Object.keys(goldPure.appFeedback?.ratings || {}).length + Object.keys(goldPure.appFeedback?.thumbs || {}).length} votos</span>
            </div>
            <form class="hub-suggestion-form" hidden=${isAppAdmin} onSubmit=${submitAppSuggestion}>
              <input type="text" maxlength="240" value=${appSuggestionDraft} placeholder="Opina sobre la app. Deja una sugerencia…" aria-label="Opina sobre la app. Deja una sugerencia" disabled=${isAdminIdentity && adminUserPreview} onInput=${(event) => { setAppSuggestionDraft(event.currentTarget.value); setAppFeedbackNotice(''); }} />
              <button type="submit" disabled=${!appSuggestionDraft.trim() || (isAdminIdentity && adminUserPreview)}>ENVIAR</button>
            </form>
            <span class="hub-feedback-notice" role="status" hidden=${isAppAdmin}>${appFeedbackNotice}</span>
            ${isAppAdmin && html`
              <details class="hub-admin-feedback">
                <summary>OPINIONES Y SUGERENCIAS · ADMINISTRACIÓN</summary>
                <div class="hub-admin-feedback-list">
                  <strong>VOTOS</strong>
                  ${Object.entries(goldPure.appFeedback?.ratings || {}).map(([addr, rating]) => html`
                    <div class="hub-admin-feedback-entry" key=${`rating-${addr}`}>
                      <span>${nameFor(addr, game.profileNames?.[addr]?.name || 'Jugador')}</span>
                      <b aria-label=${`${rating} estrellas`}>${'★'.repeat(Number(rating) || 0)}</b>
                    </div>
                  `)}
                  ${Object.entries(goldPure.appFeedback?.thumbs || {}).map(([addr, voter]) => html`
                    <div class="hub-admin-feedback-entry" key=${`thumb-${addr}`}>
                      <span>${nameFor(addr, voter?.name || game.profileNames?.[addr]?.name || 'Jugador')}</span><b>👍</b>
                    </div>
                  `)}
                  ${!Object.keys(goldPure.appFeedback?.ratings || {}).length && !Object.keys(goldPure.appFeedback?.thumbs || {}).length && html`<span class="hub-admin-feedback-empty">Todavía no hay votos.</span>`}
                  <strong>SUGERENCIAS</strong>
                  ${(goldPure.appFeedback?.suggestions || []).slice().reverse().map((suggestion) => html`
                    <article class="hub-admin-suggestion" key=${suggestion.id}>
                      <b>${nameFor(suggestion.addr, suggestion.name || 'Jugador')}</b>
                      <span>${suggestion.text}</span>
                    </article>
                  `)}
                  ${!(goldPure.appFeedback?.suggestions || []).length && html`<span class="hub-admin-feedback-empty">Todavía no hay sugerencias.</span>`}
                </div>
              </details>
            `}
            <details class="hub-about">
              <summary>Sobre la app</summary>
              <div class="hub-about-body">
                <div class="hub-about-identity"><span aria-hidden="true">✦</span><div><strong>D' todo un Chin</strong><small>Aprender · compartir · divertirnos</small></div></div>
                <p><strong>Creada y administrada por</strong><br /><span>Johanna Vásquez</span></p>
                <p>Un espacio para compartir, pasar el rato y divertirnos sanamente mientras aprendemos.</p>
                <span class="hub-about-date">Creada el 15/oct/2026</span>
              </div>
            </details>
          </section>
          <section class="cafe-final2" aria-label="Invitar un café">
            <div class="cafe-final-callout">
              <a class="taza-link" href="https://www.paypal.me/johannavqz12" target="_blank" rel="noopener noreferrer" aria-label="Abrir PayPal para invitar un café">
                <span class="taza2" aria-hidden="true"><i class="taza-vapor taza-vapor-one"></i><i class="taza-vapor taza-vapor-two"></i><i class="taza-vapor taza-vapor-three"></i></span>
              </a>
              <a class="btn-cafe-final2" href="https://www.paypal.me/johannavqz12" target="_blank" rel="noopener noreferrer" aria-label="Por si me invitas un café">🤏🏽 😊 Por si me invitas un café</a>
            </div>
            <details class="cafe-donation-disclosure">
              <summary>Aviso de donación · opcional</summary>
              <div class="cafe-donation-copy">
                <section class="donation-reward-system" aria-label="Premios por donación">
                  <strong class="donation-reward-system-title">PREMIOS POR DONACIÓN</strong>
                  <p class="donation-reward-message">Como agradecimiento por tu apoyo, la administradora te envía este fuerte abrazo 🤗 y un código personal para visitar la tienda para donantes. Si quieres, avisa aquí a la administradora. El aviso es opcional, pero es necesario para poder entregarte tu premio.</p>
                </section>
                <button type="button" class="cafe-donation-report" disabled=${isAppAdmin || hasReportedPaypalDonation || paypalDonationNoticeText === 'Enviando aviso…' || paypalDonationNoticeText.startsWith('Aviso enviado')} onClick=${reportPaypalDonation}>${isAppAdmin ? 'OPCIÓN PARA USUARIOS' : hasReportedPaypalDonation || paypalDonationNoticeText.startsWith('Aviso enviado') ? 'AVISO ENVIADO' : 'AVISAR'}</button>
                <span role="status">${paypalDonationNoticeText || (hasReportedPaypalDonation ? 'Ya enviaste un aviso. No se necesita repetirlo.' : '')}</span>
              </div>
            </details>
          </section>
          <div class="hub-logout-row">
            <button type="button" class="logout-session-button" onClick=${closeAppSession}>CERRAR SESIÓN</button>
          </div>
        </section>
      `}
      ${html`
      <div class="game-screen" hidden=${renderMode === 'home'}>
      <header class="topbar">
        <div class="topbar-exit-actions">
          <button type="button" class="back-to-hub" aria-label="Salir de esta trivia" title="Volver a elegir juego" onClick=${returnToHub}>SALIR</button>
          ${renderMode === 'domino' && dominoAbandonAction && html`<button type="button" class="domino-topbar-abandon" onClick=${dominoAbandonAction}>ABANDONAR PARTIDA</button>`}
          ${renderMode === 'domino' && !renderIsSolo && html`<div class="domino-topbar-room-widget">
            <button class="leaderboard-toggle domino-topbar-room-toggle" type="button" aria-expanded=${playersOpen} aria-controls="domino-topbar-room-popover" onClick=${() => setPlayersOpen((open) => !open)}>
              <span>EN SALA</span><strong>${roomPlayers.length}</strong>
            </button>
            ${playersOpen && html`<section class="leaderboard-popover domino-topbar-room-popover" id="domino-topbar-room-popover" role="region" aria-label="Participantes presentes en la sala de Dominó">
              <div class="score-heading"><span>EN SALA · DOMINÓ</span><span class="score-heading-icon">♟</span></div>
              <div class="score-list">${roomPlayers.length ? roomPlayers.map((player, index) => html`
                <div class="score-row room-player-row" key=${player.addr}>
                  <span class="rank-number">${index + 1}</span>
                  <button type="button" class="score-name profile-link" style=${nameStyleFor(player.addr)} title=${`Ver perfil de ${nameFor(player.addr, player.name || 'Jugador')}`} onClick=${() => setProfilePlayer({ addr: player.addr, name: nameFor(player.addr, player.name || 'Jugador') })}>${nameFor(player.addr, player.name || 'Jugador')}${player.addr === session.selfAddr ? ' · tú' : ''}</button>
                </div>
              `) : html`<div class="empty-score">Aún no hay participantes presentes en esta sala.</div>`}</div>
            </section>`}
          </div>`}
        </div>
        ${!renderIsSolo && ['simon', 'stop', 'poker', 'billiards', 'domino'].includes(renderMode) && html`<div class=${`room-number-switch ${renderMode === 'stop' ? 'room-number-switch-stop' : ''}`} role="group" aria-label=${`${renderMode === 'simon' ? 'Simón dice' : renderMode === 'stop' ? 'STOP' : renderMode === 'poker' ? 'Póker' : renderMode === 'domino' ? 'Dominó' : 'Billar'}: elegir sala numerada`}>
          <span class="room-switch-label">SALA</span>
          ${[1, 2, 3, 4, 5].map((roomNumber) => {
            const roomOccupancy = renderMode === 'stop'
              ? (stopRoomStates[STOP_ROOM_IDS[roomNumber - 1]]?.players || []).length
              : renderMode === 'domino'
                ? new Set([
                  ...(goldPure.dominoRooms?.[DOMINO_ROOM_IDS[roomNumber - 1]]?.players || []).map((player) => player.addr),
                  ...(goldPure.dominoRooms?.[DOMINO_ROOM_IDS[roomNumber - 1]]?.matchPlayers || []).map((player) => player.addr),
                ].filter(Boolean)).size
                : renderMode === 'simon'
                  ? (() => {
                    const roomState = simonRoomStates[SIMON_ROOM_IDS[roomNumber - 1]];
                    const lobby = roomState?.salaSimonGlobal || { jugadores: [], cola: [] };
                    const occupied = new Set([
                      ...(lobby.cola || []).map((player) => player.addr),
                      ...(roomState?.players || []).map((player) => player.addr),
                    ].filter(Boolean));
                    return Math.min(2, occupied.size);
                  })()
                  : renderMode === 'poker'
                    ? (pokerRoomStates[POKER_ROOM_IDS[roomNumber - 1]]?.players || []).length
                    : renderMode === 'billiards'
                      ? new Set([
                        ...(goldPure.billiardsRooms?.[BILLIARDS_ROOM_IDS[roomNumber - 1]]?.players || []).map((player) => player.addr),
                        ...(goldPure.billiardsRooms?.[BILLIARDS_ROOM_IDS[roomNumber - 1]]?.matchPlayers || []).map((player) => player.addr),
                      ].filter(Boolean)).size
                      : 0;
            const roomCapacity = renderMode === 'stop' ? 5
              : renderMode === 'simon' || renderMode === 'billiards' ? 2 : 4;
            const roomOccupied = roomOccupancy > 0;
            const roomPartial = roomOccupied && roomOccupancy < roomCapacity;
            return html`<button type="button" class=${`room-number-button ${(roomSelections[renderMode] || 1) === roomNumber ? 'is-active' : ''} ${roomOccupied ? 'is-occupied' : ''} ${roomPartial ? 'is-partial' : ''}`} aria-label=${renderMode === 'stop' ? `Sala ${roomNumber}: ${roomOccupancy} de 5 puestos ocupados` : `Sala ${roomNumber}: ${roomOccupancy} jugador(es) en mesa o en cola${roomPartial ? ', parcialmente ocupada' : roomOccupied ? ', completa' : ', vacía'}`} aria-pressed=${(roomSelections[renderMode] || 1) === roomNumber} title=${renderMode === 'stop' ? `Sala ${roomNumber} · ${roomOccupancy}/5 jugadores` : `Sala ${roomNumber} · ${roomOccupancy}/${roomCapacity} jugadores${roomPartial ? ' · parcialmente ocupada' : roomOccupied ? ' · completa' : ' · vacía'}`} onClick=${() => selectNumberedRoom(roomNumber)} key=${roomNumber}>${roomNumber}${renderMode === 'stop' && html`<small class="room-number-occupancy">${roomOccupancy}/5</small>`}</button>`;
          })}
        </div>`}
        <div class="header-actions">
          ${isAdminIdentity && renderMode !== 'radio' && html`<button class="admin-test-mode-button" type="button" aria-pressed=${adminUserPreview} title=${adminUserPreview ? 'Volver a la vista de administrador' : 'Probar la app con la vista de usuario'} onClick=${() => setAdminUserPreview((value) => !value)}>${adminUserPreview ? 'VOLVER A ADMIN' : 'VER COMO USUARIO'}</button>`}
          <button class="theme-toggle-button" type="button" aria-label=${lightTheme ? 'Cambiar a modo oscuro' : 'Cambiar a modo claro'} title=${lightTheme ? 'Cambiar a modo oscuro' : 'Cambiar a modo claro'} aria-pressed=${lightTheme} onClick=${() => setLightTheme((current) => !current)}>${lightTheme ? '☀' : '☾'}</button>
          <div class="room-accent-widget">
            <button class="room-accent-toggle" type="button" aria-label="Elegir color de esta sala" title="Elegir color de esta sala" aria-expanded=${roomAccentPickerOpen} aria-controls="room-accent-popover" onClick=${() => setRoomAccentPickerOpen((open) => !open)}><span class="room-accent-swatch" style=${{ '--room-accent-option': roomAccentColor || 'var(--color-trivia-accent)' }} aria-hidden="true"></span><span class="room-accent-label">COLOR</span></button>
            ${roomAccentPickerOpen && html`<section class="room-accent-popover" id="room-accent-popover" role="group" aria-label="Color personal de esta sala">
              <strong>COLOR DE ESTA SALA</strong>
              <button type="button" class="room-accent-default" aria-pressed=${!roomAccentColor} onClick=${() => chooseRoomAccent('')}>Usar color predeterminado</button>
              <div class="room-accent-options">
                ${ROOM_ACCENT_OPTIONS.map((option) => html`<button type="button" class=${`room-accent-option ${roomAccentColor === option.value ? 'is-selected' : ''}`} style=${{ '--room-accent-option': option.value }} aria-label=${`Elegir color ${option.label}`} title=${option.label} aria-pressed=${roomAccentColor === option.value} onClick=${() => chooseRoomAccent(option.value)} key=${option.value}><i aria-hidden="true"></i><span>${option.label}</span></button>`)}
              </div>
            </section>`}
          </div>
          <button class="holiday-toggle-button" type="button" aria-label=${holidayAudioMessage || (holidayMusicOn ? 'Apagar jingle navideño' : 'Encender jingle navideño')} title=${holidayAudioMessage || (holidayMusicOn ? 'Apagar jingle navideño' : 'Encender jingle navideño')} aria-pressed=${holidayMusicOn} onClick=${toggleHolidayMusic}>${holidayMusicOn ? '♫' : '♪'}</button>
          <button class="hub-reload-button" type="button" aria-label="Actualizar página" title="Actualizar página" onClick=${refreshPage}>↻</button>
          <div class="room-profile-actions">
            <button class=${`my-profile-button ${isAdminIdentity ? '' : (localEquipped.frame || '')}`} style=${{ '--profile-color': profileColorFor(localIdentity) || 'var(--color-trivia-accent)' }} type="button" aria-label="Mi perfil" title="Mi perfil" onClick=${() => setProfilePlayer({ addr: localIdentity, name: nameFor(localIdentity, session.selfName) })}>${avatarFor(localIdentity, session.selfName)}</button>
          </div>
        </div>
      </header>

      <div class="game-layout">
        <div class="radio-persistent-slot" hidden=${renderMode !== 'radio'}>
          ${hasEntered && html`<${RadioRoomErrorBoundary} key=${radioRetryKey} onRetry=${() => setRadioRetryKey((key) => key + 1)}>
            <${RadioRoom}
              state=${goldPure.radio || radioGame}
              adminPreview=${adminUserPreview && isAdminIdentity}
              addr=${session.selfAddr || localIdentity}
              colorKey=${goldPure.profileByAddr?.[session.selfAddr || localIdentity] || (session.selfAddr || localIdentity)}
              name=${nameFor(session.selfAddr || localIdentity, session.selfName || entryNameDraft || 'Jugador')}
              profileColors=${radioProfileColors}
              nameStyleFor=${nameStyleFor}
              onOpenProfile=${(playerAddr, playerName) => setProfilePlayer({ addr: playerAddr, name: nameFor(playerAddr, playerName) })}
              realtime=${session.realtime}
              presenceEnabled=${hasEntered}
              viewActive=${renderMode === 'radio'}
              roomPlayers=${roomPlayers}
              listenEnabled=${radioListening}
              onListenEnabledChange=${setRadioListening}
              stickers=${localInventory}
              equippedSound=${localSoundId}
              radioStickerUses=${goldPure.radioStickerUses?.[economyIdentity] || goldPure.radioStickerUses?.[session.selfAddr || localIdentity] || {}}
              shopRestrictions=${shopRestrictionList(goldPure)}
              donationPrizeCatalog=${goldPure.donationPrizeCatalog || []}
              onAction=${(payload) => { try { session.send({ ...payload, roomId: RADIO_ROOM_ID }); } catch { /* The shared-send queue retries when available. */ } }}
            />
          </${RadioRoomErrorBoundary}>`}
        </div>
        ${waitingForRoomPlayer ? html`
          <section class="question-card multiplayer-wait-card" role="status" aria-live="polite">
            <div class="multiplayer-wait-content">
              <span class="multiplayer-wait-count">EN SALA: ${roomPlayers.length} ${roomPlayers.length === 1 ? 'jugador' : 'jugadores'}</span>
              <h1>${currentGame.round > 0 ? 'Ronda terminada' : 'Cargando trivia...'}</h1>
              <p>${currentGame.round > 0 ? 'La ronda terminó. La sala está esperando una nueva selección.' : roomPlayers.length >= 2 ? 'La sala está lista. Inicia la primera ronda cuando quieras.' : roomPlayers.length === 1 ? 'Hay 1 jugador. Puedes iniciar la primera ronda cuando quieras.' : 'Esperando jugadores…'}</p>
              ${forceStartNotice && html`<span class="stop-status" role="status">${forceStartNotice}</span>`}
            </div>
          </section>
        ` : renderMode === 'domino' ? html`
          <${DominoRoom}
            state=${dominoGame}
            roomId=${selectedDominoRoomId}
            roomPlayers=${roomPlayers}
            addr=${session.selfAddr || localIdentity}
            name=${nameFor(session.selfAddr || localIdentity, session.selfName || entryNameDraft || 'Jugador')}
            solo=${renderIsSolo}
            spectator=${spectatorMode}
            nameStyleFor=${nameStyleFor}
            onOpenProfile=${(playerAddr, playerName) => setProfilePlayer({ addr: playerAddr, name: nameFor(playerAddr, playerName) })}
            onAbandonControl=${dominoAbandonRegisterRef.current}
            onAction=${(payload) => { try { session.send({ ...payload, roomId: selectedDominoRoomId }); } catch { /* Shared session queue retries when available. */ } }}
          />
        ` : renderMode === 'stop' ? html`
          <section class="question-card stop-card" aria-live="polite">
            <header class="stop-heading">
              <div class="stop-room-widget">
                <button class="leaderboard-toggle stop-widget-toggle" type="button" aria-expanded=${playersOpen} aria-controls="stop-room-popover" onClick=${() => setPlayersOpen((open) => !open)}>
                  <span>EN SALA</span><strong>${roomPlayers.length}</strong>
                </button>
                <section class="leaderboard-popover stop-room-popover" id="stop-room-popover" role="region" aria-label="Jugadores en sala" hidden=${!playersOpen}>
                  <div class="score-heading"><span>JUGADORES EN SALA · STOP</span><span class="score-heading-icon">♟</span></div>
                  <div class="score-list">
                    ${roomPlayers.length ? roomPlayers.map((player, index) => html`
                      <div class="score-row room-player-row" key=${player.addr}>
                        <span class="rank-number">${index + 1}</span>
                        <button type="button" class="score-name profile-link" style=${nameStyleFor(player.addr)} title=${`Ver perfil de ${nameFor(player.addr, player.name || 'Jugador')}`} onClick=${() => setProfilePlayer({ addr: player.addr, name: nameFor(player.addr, player.name || 'Jugador') })}>${nameFor(player.addr, player.name || 'Jugador')}${player.addr === session.selfAddr ? ' · tú' : ''}</button>
                      </div>
                    `) : html`<div class="empty-score">Aún no hay participantes presentes en esta sala.</div>`}
                  </div>
                </section>
              </div>
              <div class="stop-heading-copy">
                <span class="simon-kicker">STOP · ${renderIsSolo ? 'SOLO' : spectatorMode ? 'ESPECTADOR' : 'HASTA 5 JUGADORES'}</span>
                ${stopGame.phase !== 'lobby' && html`<strong class="stop-round-label">${stopGame.phase === 'active' ? `RONDA ${stopGame.round} · LETRA ${stopGame.letter}` : stopGame.phase === 'review' ? `RONDA ${stopGame.round} · VOTACIÓN` : `RONDA ${stopGame.round} · RESULTADOS`}</strong>`}
              </div>
              <div class="stop-heading-actions">
                <div class="stop-leaderboard-widget">
                  <button class="leaderboard-toggle stop-widget-toggle" type="button" aria-expanded=${leaderboardOpen} aria-controls="stop-leaderboard-popover" onClick=${() => setLeaderboardOpen((open) => !open)}>
                    <span>TOP 10</span>
                  </button>
                  <section class="leaderboard-popover stop-leaderboard-popover" id="stop-leaderboard-popover" role="region" aria-label="Top 10 de STOP" hidden=${!leaderboardOpen}>
                    <div class="score-heading"><span>TOP 10 · STOP</span><span class="score-heading-icon">◆</span></div>
                    <div class="score-list">
                      ${stopTopScores.length ? stopTopScores.slice(0, 10).map(([address, score], index) => html`
                        <div class=${`score-row ${address === session.selfAddr ? 'is-self' : ''}`} key=${address}>
                          <span class="rank-number">${index + 1}</span>
                          <button type="button" class="score-name profile-link" style=${nameStyleFor(address)} title=${`Ver perfil de ${nameFor(address, score.name)}`} onClick=${() => setProfilePlayer({ addr: address, name: nameFor(address, score.name) })}>${nameFor(address, score.name)}${address === session.selfAddr ? ' · tú' : ''}</button>
                          <strong class="score-points">${Number(score.points) || 0}<small> pts</small></strong>
                        </div>
                      `) : html`<div class="empty-score">Todavía no hay puntos en STOP.</div>`}
                    </div>
                    <div class="score-footnote">Puntos acumulados en las cinco salas multijugador de STOP.</div>
                  </section>
                </div>
                ${stopGame.phase === 'active' && html`<strong class="stop-timer">${formatTime(stopRemaining)}</strong>`}
              </div>
            </header>
            ${stopGame.phase === 'active' ? html`
              <div class="stop-active-panel">
                <div class="stop-player-strip" aria-label="Jugadores de la ronda">
                  ${stopGame.players.map((player, index) => html`<span class=${`stop-player-chip ${player.addr === session.selfAddr ? 'is-self' : ''}`} key=${player.addr}><button type="button" class="profile-link" style=${nameStyleFor(player.addr)} title=${`Ver perfil de ${nameFor(player.addr, player.name)}`} onClick=${() => setProfilePlayer({ addr: player.addr, name: nameFor(player.addr, player.name) })}>${index + 1}. ${nameFor(player.addr, player.name)}</button>${Object.keys(stopGame.answers?.[player.addr]?.values || {}).some((category) => String(stopGame.answers[player.addr].values[category] || '').trim()) ? ' · LISTO' : ''}</span>`)}
                </div>
                <div class="stop-letter-prompt">Escribe una respuesta que empiece con <strong>${stopGame.letter}</strong></div>
                ${stopIsPlayer ? html`
                  <div class="stop-answer-form">
                    <div class="stop-fields">
                      ${stopGame.categories.map((category) => {
                        const answerStatus = stopAnswerStatus(category, stopDraft[category], stopGame.letter);
                        const statusText = answerStatus === 'valid' ? 'VÁLIDA'
                          : answerStatus === 'wrong-letter' ? `NO EMPIEZA CON ${stopGame.letter} · 0`
                            : answerStatus === 'unknown' ? 'POR REVISAR · VOTA EN LA REVISIÓN' : 'VACÍA · 0';
                        return html`<label class="stop-field" key=${category}>
                          <span>${category}</span>
                          <input type="text" maxlength="80" autocomplete="off" value=${stopDraft[category] || ''} onInput=${(event) => setStopDraft((draft) => ({ ...draft, [category]: event.currentTarget.value }))} aria-label=${`${category}, empieza con ${stopGame.letter}`} aria-invalid=${answerStatus === 'wrong-letter'} />
                          <small class=${`stop-field-status stop-field-status-${answerStatus}`}>${statusText}</small>
                        </label>`;
                      })}
                    </div>
                    <div class="stop-actions">
                      <button type="button" class="stop-call-button" disabled=${!stopCanCall} onClick=${callStop}>¡STOP!</button>
                      <button type="button" class="stop-abandon-button" onClick=${abandonStopGame}>ABANDONAR PARTIDA</button>
                    </div>
                  </div>
                ` : html`<div class="stop-spectator-note">
                  <span>${spectatorMode ? 'Estás viendo esta partida en modo espectador.' : 'Estás mirando. Únete para responder en esta ronda.'}</span>
                  ${renderStopQueueControls()}
                  ${stopIsQueued && html`<span>Estás en cola; entrarás cuando haya un puesto disponible.</span>`}
                  ${!stopIsPlayer && !stopIsQueued && html`<span>La partida está en curso. Puedes mirar o pedir turno para la próxima ronda.</span>`}
                </div>`}
                ${renderStopQueuePanel()}
                <div class="stop-status" role="status">${stopNotice || (stopCanCall ? 'Ya puedes pedir STOP; las planillas se enviarán automáticamente para su revisión.' : stopIsPlayer ? 'Completa las categorías; tus respuestas se guardan automáticamente y podrás pedir STOP cuando estén listas.' : 'Los jugadores están respondiendo.')}</div>
              </div>
            ` : stopGame.phase === 'review' ? html`
              <div class="stop-review-phase">
                <header class="stop-review-screen-heading">
                  <div><span>REVISIÓN OBLIGATORIA · RONDA ${stopGame.round}</span><strong>LETRA ${stopGame.letter}</strong></div>
                </header>
                ${renderStopReviewPanel(stopGame, true)}
                ${renderStopQueuePanel()}
                ${!stopIsPlayer && html`<div class="stop-spectator-note"><span>Solo los jugadores pueden votar. Puedes esperar para jugar en la siguiente ronda.</span>${renderStopQueueControls()}</div>`}
                <div class="stop-review-footer">
                  <span role="status">${stopIsPlayer
                    ? !stopReviewSheetsSubmitted
                      ? `${Object.values(stopGame.reviewSubmitted || {}).filter(Boolean).length}/${stopGame.players.length} planillas recibidas; espera a que todas se envíen.`
                      : stopCanMarkReviewed
                        ? `${Object.values(stopGame.reviewed || {}).filter(Boolean).length}/${stopGame.players.length} jugadores marcaron la revisión.`
                        : 'Marca ACEPTAR o RECHAZAR en cada respuesta pendiente de otros jugadores antes de terminar.'
                    : 'Estás mirando; solo los jugadores pueden revisar y votar.'}</span>
                  ${stopIsPlayer && html`<button type="button" class="stop-review-done-button" disabled=${!!stopGame.reviewed?.[stopSelfAddress] || !stopCanMarkReviewed} onClick=${markStopReviewed}>${stopGame.reviewed?.[stopSelfAddress] ? '✓ YA REVISASTE' : 'YA REVISÉ TODO'}</button>`}
                  ${stopIsPlayer && html`<button type="button" class="stop-abandon-button" onClick=${abandonStopGame}>ABANDONAR PARTIDA</button>`}
                </div>
              </div>
            ` : stopGame.phase === 'result' ? html`
              <div class="stop-result-panel">
                <div class="stop-result-title">${stopGame.result?.reason === 'abandon' ? `¡Gana${(stopGame.result?.winners || []).length === 1 ? '' : 'n'} ${(stopGame.result?.winners || []).map((player) => nameFor(player.addr, player.name)).join(' y ')} por abandono!` : stopGame.round >= 5 ? '¡FIN DE LAS 5 RONDAS!' : stopGame.result?.reason === 'stop' ? '¡Se pidió STOP!' : 'Tiempo agotado'}</div>
                <div class="stop-result-copy">${stopGame.result?.reason === 'abandon' ? `La partida terminó cuando ${nameFor(stopGame.result?.abandoned, 'un jugador')} abandonó.` : `Resultado de la ronda ${stopGame.round}/5 · Votos mayoritarios validan o anulan respuestas desconocidas; cada jugador conserva el total acumulado de la serie.`}</div>
                <div class="stop-result-list">
                  ${stopGame.categories.map((category) => html`
                    <section class="stop-result-category" key=${category}>
                      <strong class="stop-result-category-title">${category}</strong>
                      <div class="stop-result-category-answers">
                        ${(stopGame.result?.players || []).map((entry) => html`
                          <div class="stop-result-answer-row" key=${entry.addr}>
                            <button type="button" class="stop-result-answer-name profile-link" style=${nameStyleFor(entry.addr)} title=${`Ver perfil de ${nameFor(entry.addr, entry.name)}`} onClick=${() => setProfilePlayer({ addr: entry.addr, name: nameFor(entry.addr, entry.name) })}>${nameFor(entry.addr, entry.name)}</button>
                            <span class="stop-result-answer">${entry.breakdown[category]?.answer || '—'}${entry.breakdown[category]?.disputed && html`<small class="stop-result-disputed">ANULADA · ${entry.breakdown[category].votes} VOTOS</small>`}${entry.breakdown[category]?.accepted && html`<small class="stop-result-accepted">ACEPTADA POR MAYORÍA · ${entry.breakdown[category].acceptVotes}/${entry.breakdown[category].votesNeeded}</small>`}${entry.breakdown[category]?.rejected && html`<small class="stop-result-rejected">RECHAZADA POR MAYORÍA · ${entry.breakdown[category].rejectVotes}/${entry.breakdown[category].votesNeeded}</small>`}${entry.breakdown[category]?.unrecognized && html`<small class="stop-result-unrecognized">SIN MAYORÍA · ACEPTAR ${entry.breakdown[category].acceptVotes}/${entry.breakdown[category].votesNeeded} · RECHAZAR ${entry.breakdown[category].rejectVotes}/${entry.breakdown[category].votesNeeded}</small>`}</span>
                            <b class="stop-result-answer-points">${entry.breakdown[category]?.points || 0}</b>
                          </div>
                        `)}
                      </div>
                    </section>
                  `)}
                </div>
                <div class="stop-total-board">
                  <strong>PUNTUACIÓN TOTAL ACUMULADA</strong>
                  ${Object.entries(stopGame.scores).sort((a, b) => b[1].points - a[1].points || compareText(a[1].name, b[1].name)).map(([addr, score]) => html`<span key=${addr}><button type="button" class="profile-link" style=${nameStyleFor(addr)} title=${`Ver perfil de ${nameFor(addr, score.name)}`} onClick=${() => setProfilePlayer({ addr, name: nameFor(addr, score.name) })}>${nameFor(addr, score.name)}</button> <b>${score.points}</b></span>`)}
                </div>
                <div class="stop-actions">
                  ${stopIsPlayer && html`<button type="button" class="stop-save-button" disabled=${!stopCanStartNow} onClick=${startStopRound}>${stopNextRoundWait ? `${stopGame.round >= 5 ? 'NUEVA SERIE' : 'SIGUIENTE RONDA'} · ${Math.ceil((stopNextRoundAt - now) / 1000)} S` : stopGame.round >= 5 ? 'NUEVA SERIE · 5 RONDAS' : 'SIGUIENTE RONDA'}</button>`}
                  ${stopIsPlayer && html`<button type="button" class="stop-leave-button" onClick=${leaveStopGame}>SALIR DE LA PARTIDA</button>`}
                  ${renderStopQueueControls()}
                </div>
                ${renderStopQueuePanel()}
                <div class="stop-status" role="status">${stopNotice || (stopNextRoundWait ? `La siguiente ${stopGame.round >= 5 ? 'serie' : 'ronda'} comenzará en ${Math.ceil((stopNextRoundAt - now) / 1000)} segundos.` : stopGame.round >= 5 ? 'Serie terminada. Inicia una nueva serie para reiniciar el marcador de esta sala.' : 'La siguiente ronda comenzará automáticamente en breve.')}</div>
              </div>
            ` : html`
              <div class="stop-lobby">
                <div class="stop-lobby-top">
                  <div class="stop-lobby-title">Jugadores <strong>${stopGame.players.length}/5</strong></div>
                  <div class="stop-player-list">
                    ${stopGame.players.length ? stopGame.players.map((player, index) => html`<span class=${`stop-player-chip ${player.addr === session.selfAddr ? 'is-self' : ''}`} key=${player.addr}><button type="button" class="profile-link" style=${nameStyleFor(player.addr)} title=${`Ver perfil de ${nameFor(player.addr, player.name)}`} onClick=${() => setProfilePlayer({ addr: player.addr, name: nameFor(player.addr, player.name) })}>${index + 1}. ${nameFor(player.addr, player.name)}${player.addr === session.selfAddr ? ' · tú' : ''}</button></span>`) : html`<span class="stop-empty">Aún no hay jugadores; puedes mirar mientras esperas.</span>`}
                  </div>
                  <div class="stop-join-actions">
                    ${renderStopQueueControls()}
                    ${stopIsPlayer && html`<button type="button" class="stop-leave-button" onClick=${leaveStopGame}>SALIR · QUEDARME MIRANDO</button>`}
                    <span class="stop-player-hint">${stopIsQueued ? 'Estás en cola; entrarás cuando se libere un puesto.' : stopGame.players.length === 0 ? 'Esperando jugadores...' : stopGame.players.length === 1 ? 'Esperando 1 más...' : stopGame.players.length >= 5 ? 'Sala completa · máximo 5 jugadores.' : 'Ya pueden iniciar la ronda; máximo 5 jugadores.'} Quien no se una puede mirar.</span>
                  </div>
                  ${renderStopQueuePanel()}
                </div>
                <div class="stop-category-picker">
                  <strong>CATEGORÍAS DE LA RONDA</strong>
                  <div class="stop-category-grid">
                    ${STOP_CATEGORIES.map((category) => html`<button type="button" class=${`stop-category-button ${stopGame.categories.includes(category) ? 'is-selected' : ''}`} aria-pressed=${stopGame.categories.includes(category)} disabled=${!stopIsPlayer} onClick=${() => toggleStopCategory(category)} key=${category}>${category}</button>`)}
                  </div>
                  <span class="stop-category-note">Los jugadores eligen las categorías antes de empezar. La letra se sortea automáticamente.</span>
                </div>
                <div class="stop-lobby-footer">
                  ${stopIsPlayer && html`<button type="button" class="stop-start-button" disabled=${!stopCanStart} onClick=${startStopRound}>INICIAR RONDA</button>`}
                  <span class="stop-status" role="status">${stopNotice || (stopIsPlayer ? stopGame.players.length < stopMinimumPlayers ? 'Esperando 1 más...' : renderIsSolo ? 'Tu partida local está lista.' : 'Ya pueden iniciar la ronda.' : spectatorMode ? 'Estás viendo la sala como espectador.' : 'Únete para jugar; también puedes quedarte en la sala y mirar.')}</span>
                </div>
              </div>
            `}
          </section>
        ` : renderMode === 'radio' ? null : renderMode === 'billiards' ? html`
          <${BilliardsRoom}
            state=${billiardsGame}
            roomId=${selectedBilliardsRoomId}
            roomPlayers=${roomPlayers}
            addr=${session.selfAddr || localIdentity}
            name=${nameFor(session.selfAddr || localIdentity, session.selfName || entryNameDraft || 'Jugador')}
            solo=${renderIsSolo}
            spectator=${spectatorMode}
            globalLeaders=${billiardsGlobalTop}
            nameStyleFor=${nameStyleFor}
            onOpenProfile=${(playerAddr, playerName) => setProfilePlayer({ addr: playerAddr, name: nameFor(playerAddr, playerName) })}
            onAction=${(payload) => { try { session.send({ ...payload, roomId: selectedBilliardsRoomId }); } catch { /* Retry through the shared-send queue when available. */ } }}
          />
        ` : renderMode === 'poker' ? html`
          <${PokerRoom}
            state=${pokerGame}
            roomId=${selectedPokerRoomId}
            roomPlayers=${roomPlayers}
            addr=${session.selfAddr || localIdentity}
            name=${nameFor(session.selfAddr || localIdentity, session.selfName || entryNameDraft || 'Jugador')}
            solo=${renderIsSolo}
            spectator=${spectatorMode}
            globalLeaders=${pokerPointLeaders}
            nameStyleFor=${nameStyleFor}
            onOpenProfile=${(playerAddr, playerName) => setProfilePlayer({ addr: playerAddr, name: nameFor(playerAddr, playerName) })}
            onAction=${(payload) => { try { session.send({ ...payload, roomId: selectedPokerRoomId }); } catch { /* The shared-send queue retries when available. */ } }}
          />
        ` : renderMode === 'simon' ? renderIsSolo ? html`<${SoloSimonPanel} />` : html`
          <section class="question-card simon-card" aria-live="polite">
            <div class="simon-heading">
              <div class="simon-heading-copy">
                <span class="simon-kicker">${simonGame.phase === 'lobby' ? 'SIMÓN DICE' : 'SIMÓN DICE · DUELO'}${spectatorMode && !simonIsParticipant ? ' · ESPECTADOR' : ''}</span>
                <strong class="simon-round">${simonGame.phase === 'lobby' ? '2 jugadores' : simonGame.phase === 'complete' ? 'Partida terminada' : ['rolling', 'reroll'].includes(simonGame.phase) ? 'Tirada de dado' : simonGame.phase === 'rollReveal' ? 'Resultados del dado' : simonGame.phase === 'choosing' ? 'Elige modalidad' : `Ronda ${simonGame.round}`}</strong>
              </div>
              <div class="simon-heading-actions">
                ${renderSimonRoomList('simon-heading')}
                ${renderSimonLeaderboard('simon-heading')}
                <strong class="simon-clock">${simonGame.phase === 'active' ? `${Math.ceil(simonRemaining / 1000)}s` : ['rolling', 'reroll', 'rollReveal'].includes(simonGame.phase) ? '🎲' : ''}</strong>
              </div>
            </div>
            ${simonGame.phase === 'lobby' ? html`
              <div class="simon-lobby">
                <div class="simon-lobby-intro">
                  <div class="simon-lobby-sidebar">
                    <div class="simon-queue-panel">
                      <div class="simon-queue-heading"><strong>COLA DE JUEGO</strong><span>En cada partida juegan solo Jugador 1 y Jugador 2. Pide turno: los dos primeros de la cola juegan; los demás esperan o miran. La máquina no participa en multijugador.</span></div>
                      <div class="simon-queue-list">
                    ${simonQueue.length ? simonQueue.map((player, index) => html`
                      <div class=${`simon-queue-row ${index < 2 ? 'is-next' : ''}`} key=${player.addr}>
                        <b>${index + 1}</b><span><button type="button" class="profile-link" style=${nameStyleFor(player.addr)} title=${`Ver perfil de ${nameFor(player.addr, player.name)}`} onClick=${() => setProfilePlayer({ addr: player.addr, name: nameFor(player.addr, player.name) })}>${nameFor(player.addr, player.name)}</button></span>
                        ${index === 0 ? html`<em>PRÓXIMO</em>` : index === 1 ? html`<em>DESPUÉS</em>` : null}
                      </div>
                    `) : html`<div class="simon-queue-empty">La cola está vacía. Puedes pedir turno cuando quieras o quedarte esperando en la sala.</div>`}
                  </div>
                      <div class="simon-queue-actions">
                        <button type="button" class="simon-queue-button" disabled=${!simonCanQueue} onClick=${requestSimonTurn}>${simonSelfQueued ? 'YA ESTÁS EN LA COLA' : simonCoolingDown ? 'ESPERA PARA PEDIR TURNO' : 'PEDIR SIGUIENTE TURNO'}</button>
                        ${simonSelfQueued && html`<button type="button" class="simon-queue-button simon-queue-button-secondary" onClick=${leaveSimonQueue}>ABANDONAR COLA</button>`}
                        ${simonCanStart && html`<button type="button" class="simon-start-button" disabled=${!!simonPendingAction} onClick=${startSimonMatch}>${simonPendingAction?.type === 'simonStart' ? 'INICIANDO…' : 'INICIAR PARTIDA'}</button>`}
                      </div>
                      ${simonCoolingDown && html`<span class="simon-status-line" role="status">Podrás pedir turno en ${formatTime(simonSelfCooldown - now)}.</span>`}
                      <span class="simon-status-line" role="status">${simonNotice || (simonPendingAction?.type === 'simonStart' ? 'Iniciando la partida; esperando confirmación de la sala…' : simonQueue.length < 2 ? 'Esperando a que se unan dos jugadores a la cola…' : !simonCanStart ? 'Los dos primeros de la cola iniciarán la partida.' : 'Gana quien llegue a 3 rondas ganadas o quien sobreviva cuando el rival pierda sus 3 vidas.')}</span>
                    </div>
                  </div>
                  <div class="simon-lobby-welcome">
                    <div class="simon-lobby-title">¿Listos para memorizar?</div>
                    <p class="simon-lobby-copy">Solo juegan Jugador 1 y Jugador 2; la máquina no participa. El mayor dado elige el modo. Jugador 1 inicia con una tecla; después, cada jugador repite la secuencia completa y añade una tecla nueva. Cada tecla se muestra 2,2 segundos y hay 15 segundos por turno. El resultado dura 5 segundos y las vidas se renuevan en cada ronda.</p>
                  </div>
                </div>
              </div>
            ` : html`
              <div class="simon-player-cards">
                ${simonGame.players.map((player, index) => html`
                  <div class=${`simon-player-card ${simonGame.activePlayer === player.addr && simonGame.phase !== 'complete' ? 'is-active' : ''} ${simonGame.result?.loser === player.addr && ['incorrecta', 'tiempo'].includes(simonGame.result?.reason) ? 'has-lost-life' : ''}`} key=${player.addr}>
                    <span class="simon-player-slot">JUGADOR ${index + 1}</span>
                    <span class="simon-hearts" aria-label=${`${Number(simonGame.hearts[player.addr]) || 0} de 3 vidas`}>${'♥'.repeat(Math.max(0, Number(simonGame.hearts[player.addr]) || 0))}</span>
                    <button type="button" class="simon-player-name profile-link" style=${nameStyleFor(player.addr)} title=${`Ver perfil de ${nameFor(player.addr, player.name)}`} onClick=${() => setProfilePlayer({ addr: player.addr, name: nameFor(player.addr, player.name) })}>${nameFor(player.addr, player.name)}${player.addr === session.selfAddr ? ' · tú' : ''}</button>
                    <span class="simon-player-stats">
                      <span>${['rolling', 'reroll', 'choosing'].includes(simonGame.phase) ? `Dado: ${Number.isInteger(simonGame.rolls?.[player.addr]) ? simonGame.rolls[player.addr] : '—'}` : `Rondas: ${Number(simonGame.wins[player.addr]) || 0} · ${Number(simonGame.scores[player.addr]?.points) || 0} pts`}</span>
                    </span>
                  </div>
                `)}
              </div>
              ${simonGame.phase !== 'complete' && simonQueue.length > 0 && html`<div class="simon-active-queue" aria-label="Próximos turnos"><strong>PRÓXIMOS TURNOS</strong><span>${simonQueue.slice(0, 2).map((player, index) => html`<span key=${player.addr}>${index + 1}. <button type="button" class="profile-link" style=${nameStyleFor(player.addr)} title=${`Ver perfil de ${nameFor(player.addr, player.name)}`} onClick=${() => setProfilePlayer({ addr: player.addr, name: nameFor(player.addr, player.name) })}>${nameFor(player.addr, player.name)}${player.addr === session.selfAddr ? ' · tú' : ''}</button></span>`)}${simonQueue.length > 2 ? ` · +${simonQueue.length - 2}` : ''}</span></div>`}
              <div class="simon-instruction" role="status">
                ${simonGame.phase === 'rollReveal' ? simonGame.rollTie ? 'Empate: miren los resultados; podrán volver a lanzar en unos segundos.' : 'Estos son los resultados. Quien sacó el número mayor elegirá la modalidad.' : ['rolling', 'reroll'].includes(simonGame.phase) ? (simonGame.rollTie ? 'Empate: vuelvan a lanzar el dado.' : 'Los dos jugadores lanzan el dado; el número mayor elige el modo.') : simonGame.phase === 'choosing' ? `${nameFor(simonRollWinner, simonGame.players.find((player) => player.addr === simonRollWinner)?.name)} elige la modalidad para las cinco rondas.` : simonGame.phase === 'preview' ? Number(simonGame.rulesVersion) >= 2 ? `Memoriza la secuencia. Luego ${nameFor(simonGame.activePlayer, simonGame.players.find((player) => player.addr === simonGame.activePlayer)?.name)} debe repetirla y añadir una tecla.` : `Memoriza la secuencia de ${SIMON_MODE_LABELS[simonGame.mode]?.toLowerCase() || 'elementos'}…` : simonGame.phase === 'active' ? Number(simonGame.rulesVersion) >= 2 ? simonCanAnswer ? simonGame.sequence.length ? 'Tu turno: repite todas las teclas en orden y añade una nueva.' : 'Tu turno: elige la primera tecla de la secuencia.' : `Turno de ${nameFor(simonGame.activePlayer, simonGame.players.find((player) => player.addr === simonGame.activePlayer)?.name)}; espera y memoriza.` : simonCanAnswer ? 'Repite la secuencia antes de que termine tu turno' : `Turno de ${nameFor(simonGame.activePlayer, simonGame.players.find((player) => player.addr === simonGame.activePlayer)?.name)}` : simonGame.phase === 'complete' ? 'Partida terminada' : 'Ronda finalizada'}
              </div>
              <div class="simon-board-wrap">
                ${['rolling', 'reroll', 'rollReveal', 'choosing'].includes(simonGame.phase) ? html`
                  <div class="simon-pre-game">
                    ${simonGame.phase === 'rollReveal' ? html`
                      <div class="simon-roll-results">
                        ${simonGame.players.map((player, index) => html`<div class="simon-roll-player" key=${player.addr}><span><small>JUGADOR ${index + 1}</small>${nameFor(player.addr, player.name)}</span><strong aria-label=${`Dado de jugador ${index + 1}: ${Number.isInteger(simonGame.rolls?.[player.addr]) ? simonGame.rolls[player.addr] : 'sin lanzar'}`}><span class="simon-die-icon" aria-hidden="true">🎲</span><span class="simon-die-value">${Number.isInteger(simonGame.rolls?.[player.addr]) ? simonGame.rolls[player.addr] : '—'}</span></strong></div>`)}
                      </div>
                      <span class="simon-status-line" role="status">${simonGame.rollTie ? 'Empate: los resultados se mantienen visibles antes de volver a lanzar.' : 'Resultados del dado; la modalidad se elegirá enseguida.'}</span>
                    ` : ['rolling', 'reroll'].includes(simonGame.phase) ? html`
                      <div class="simon-roll-results">
                        ${simonGame.players.map((player, index) => html`<div class="simon-roll-player" key=${player.addr}><span><small>JUGADOR ${index + 1}</small>${nameFor(player.addr, player.name)}</span><strong aria-label=${`Dado de jugador ${index + 1}: ${Number.isInteger(simonGame.rolls?.[player.addr]) ? simonGame.rolls[player.addr] : 'sin lanzar'}`}><span class="simon-die-icon" aria-hidden="true">🎲</span><span class="simon-die-value">${Number.isInteger(simonGame.rolls?.[player.addr]) ? simonGame.rolls[player.addr] : '—'}</span></strong></div>`)}
                      </div>
                      <button type="button" class="simon-die-button" disabled=${!simonCanRoll || !!simonPendingAction} onClick=${rollSimonDie}>🎲 ${simonPendingAction?.type === 'simonRoll' ? 'ENVIANDO TU DADO…' : simonSelfRolled ? 'ESPERANDO AL OTRO JUGADOR' : simonGame.phase === 'reroll' ? 'LANZAR DE NUEVO' : 'LANZAR EL DADO'}</button>
                    ` : html`
                      <div class="simon-mode-grid">
                        ${Object.entries(SIMON_MODE_LABELS).map(([modeName, label]) => html`<button type="button" class="simon-mode-choice" disabled=${!simonCanChooseMode || !!simonPendingAction} onClick=${() => chooseSimonMode(modeName)} key=${modeName}>${label}</button>`)}
                      </div>
                      <span class="simon-status-line" role="status">${simonNotice || (simonPendingAction?.type === 'simonChooseMode' ? 'Enviando la modalidad elegida…' : simonCanChooseMode ? 'Tú sacaste el número mayor: elige un modo.' : 'Esperando a que el ganador elija el modo…')}</span>
                    `}
                  </div>
                ` : html`
                  <div class=${`simon-board simon-board-${simonGame.mode}`} aria-label=${`Casillas de ${SIMON_MODE_LABELS[simonGame.mode] || 'Simón dice'}`}>
                    ${(SIMON_MODE_ITEMS[simonGame.mode] || SIMON_COLORS).map((value, index) => {
                      const color = SIMON_COLORS[index];
                      const flashed = simonFlash?.color === value;
                      const lit = simonGame.phase === 'preview' && simonPreviewIndex >= 0 && simonGame.sequence[simonPreviewIndex] === value;
                      const feedbackClass = flashed ? (simonFlash.result === 'correct' ? 'is-correct' : 'is-incorrect') : lit ? 'is-lit' : '';
                      return html`<button type="button" class=${`simon-pad simon-pad-${color} ${feedbackClass} ${simonGame.mode === 'colors' ? 'simon-pad-color-only' : ''}`} aria-label=${String(value)} disabled=${!simonCanAnswer} onClick=${() => clickSimonColor(value)} key=${String(value)}>${simonGame.mode === 'colors' ? '' : html`<span class="simon-pad-label">${value}</span>`}</button>`;
                    })}
                  </div>
                `}
              </div>
              <div class="simon-status-line" role="status"><span>${simonNotice || (simonGame.phase === 'rollReveal' ? `Resultados visibles durante ${Math.max(0, Math.ceil((simonGame.rollRevealEndsAt - now) / 1000))} segundos.` : simonGame.phase === 'active' ? simonCanAnswer ? Number(simonGame.rulesVersion) >= 2 ? `Progreso: ${simonInput.length} de ${simonGame.sequence.length + 1} teclas · ${Math.ceil(simonRemaining / 1000)} segundos.` : `Tu secuencia: ${simonInput.length} de ${simonGame.sequence.length} · ${Math.ceil(simonRemaining / 1000)} segundos` : `El jugador activo tiene ${Number(simonGame.rulesVersion) >= 2 ? 15 : 10} segundos para responder.` : simonGame.phase === 'preview' ? `Observa la secuencia de ${SIMON_MODE_LABELS[simonGame.mode]?.toLowerCase() || 'elementos'} y prepárate.` : ['rolling', 'reroll', 'choosing'].includes(simonGame.phase) ? 'Solo el jugador con el dado más alto puede elegir la modalidad.' : simonIsParticipant ? 'Tu partida se comparte entre los dos jugadores.' : 'Estás viendo la partida.')}</span>
                ${simonGame.phase === 'complete' && !simonResultVisible && html`<div class="simon-queue-actions simon-complete-actions">
                  <strong class="simon-complete-label">PRÓXIMA PARTIDA · ${simonQueue.length ? simonQueue.slice(0, 2).map((player, index) => `${index + 1}. ${nameFor(player.addr, player.name)}`).join(' · ') : 'cola vacía'}</strong>
                  <button type="button" class="simon-queue-button" disabled=${!simonCanQueue} onClick=${requestSimonTurn}>${simonSelfQueued ? 'YA ESTÁS EN LA COLA' : simonCoolingDown ? `ESPERA ${formatTime(simonSelfCooldown - now)}` : 'PEDIR SIGUIENTE TURNO'}</button>
                  ${simonSelfQueued && html`<button type="button" class="simon-queue-button simon-queue-button-secondary" onClick=${leaveSimonQueue}>ABANDONAR COLA</button>`}
                  ${simonCanStart && html`<button type="button" class="simon-start-button" onClick=${startSimonMatch}>INICIAR SIGUIENTE PARTIDA</button>`}
                  ${simonGame.champion === session.selfAddr && (Number(simonGame.wins?.[session.selfAddr]) || 0) >= 5 && html`<button type="button" class="simon-queue-button simon-queue-button-secondary" onClick=${yieldSimonSeat}>DEJAR LA SILLA</button>`}
                </div>`}
                ${simonIsParticipant && simonGame.phase !== 'complete' && html`<button type="button" class="simon-queue-button simon-queue-button-secondary simon-abandon-button" onClick=${abandonSimonMatch}>ABANDONAR PARTIDA</button>`}
              </div>
            `}
          </section>
          ${(simonGame.phase === 'roundResult' || simonGame.phase === 'complete') && simonResultVisible && html`
            <div class="simon-result-backdrop" onClick=${(event) => { if (event.target === event.currentTarget) setSimonResultVisible(false); }}>
              <section class="simon-result-dialog" role="dialog" aria-modal="true" aria-labelledby="simon-result-title">
                <button type="button" class="result-window-close" aria-label="Cerrar resultado" title="Cerrar resultado" onClick=${() => setSimonResultVisible(false)}>×</button>
                <span class="simon-result-emoji" aria-hidden="true">${simonGame.phase === 'complete' && !simonGame.champion ? '🤝' : '😊'}</span>
                <h2 class="simon-result-title" id="simon-result-title">${simonGame.phase === 'complete' ? simonGame.champion ? simonGame.result?.reason === 'abandono' ? `¡${nameFor(simonGame.champion, simonGame.players.find((player) => player.addr === simonGame.champion)?.name)} gana por abandono!` : `¡Gana ${nameFor(simonGame.champion, simonGame.players.find((player) => player.addr === simonGame.champion)?.name)}!` : '¡Empate!' : `¡Ronda para ${nameFor(simonGame.result?.winner, simonGame.players.find((player) => player.addr === simonGame.result?.winner)?.name)}!`}</h2>
                <p class="simon-result-copy">${simonGame.phase === 'complete' ? simonGame.champion ? simonGame.result?.reason === 'abandono' ? 'El rival abandonó la partida.' : 'Gana por haber conseguido más rondas ganadas; sus puntos se acumulan en la sala.' : 'Ambos jugadores terminaron con la misma cantidad de rondas ganadas.' : simonGame.result?.reason === 'tiempo' ? `${nameFor(simonGame.result?.loser, simonGame.players.find((player) => player.addr === simonGame.result?.loser)?.name)} se quedó sin tiempo.` : simonGame.result?.reason === 'incorrecta' ? `${nameFor(simonGame.result?.loser, simonGame.players.find((player) => player.addr === simonGame.result?.loser)?.name)} tocó una opción incorrecta.` : '¡Secuencia completada correctamente!'}</p>
                ${simonGame.result && ['incorrecta', 'tiempo'].includes(simonGame.result.reason) && html`<div class="simon-life-loss" role="status"><strong>−1 VIDA</strong><span>${nameFor(simonGame.result.loser, simonGame.players.find((player) => player.addr === simonGame.result.loser)?.name)} perdió una vida</span></div>`}
                ${simonGame.phase === 'roundResult' && html`<strong class="simon-result-points">${Number(simonGame.wins?.[simonGame.result?.winner]) || 0} / 3 RONDAS GANADAS</strong>`}
                ${simonGame.phase === 'complete' && simonGame.champion && html`<strong class="simon-result-points">${simonGame.result?.reason === 'abandono' ? '+50 puntos por abandono · ' : simonGame.result?.matchAward ? '+200 puntos por ganar la partida · ' : ''}${Number(simonGame.scores?.[simonGame.champion]?.points) || 0} puntos acumulados</strong>`}
                ${simonIsParticipant && simonGame.phase !== 'complete' && html`<button type="button" class="simon-queue-button simon-queue-button-secondary" onClick=${abandonSimonMatch}>ABANDONAR PARTIDA</button>`}
                ${simonGame.phase === 'complete' && html`
                  ${renderSimonRoomList('simon-result')}
                  ${renderSimonLeaderboard('simon-result')}
                  <div class="simon-result-queue">
                    <strong>COLA PARA LA SIGUIENTE PARTIDA</strong>
                    <span>${simonQueue.length ? simonQueue.slice(0, 2).map((player, index) => `${index + 1}. ${nameFor(player.addr, player.name)}`).join(' · ') : 'Aún no hay jugadores en cola.'}</span>
                  </div>
                  <div class="simon-queue-actions">
                    <button type="button" class="simon-queue-button" disabled=${!simonCanQueue} onClick=${requestSimonTurn}>${simonSelfQueued ? 'YA ESTÁS EN LA COLA' : simonCoolingDown ? `ESPERA ${formatTime(simonSelfCooldown - now)}` : 'PEDIR SIGUIENTE TURNO'}</button>
                    ${simonSelfQueued && html`<button type="button" class="simon-queue-button simon-queue-button-secondary" onClick=${leaveSimonQueue}>ABANDONAR COLA</button>`}
                  </div>
                  ${simonCanStart && html`<button type="button" class="simon-start-button" onClick=${startSimonMatch}>INICIAR SIGUIENTE PARTIDA</button>`}
                  ${simonGame.champion === session.selfAddr && (Number(simonGame.wins?.[session.selfAddr]) || 0) >= 5 && html`<button type="button" class="simon-queue-button simon-queue-button-secondary" onClick=${yieldSimonSeat}>DEJAR LA SILLA</button>`}
                  ${simonGame.champion === session.selfAddr && simonGame.cooldowns?.[session.selfAddr] > now && html`<span class="simon-status-line">Has ganado tres revanchas seguidas; podrás volver a pedir turno en ${formatTime(simonGame.cooldowns[session.selfAddr] - now)}.</span>`}
                `}
              </section>
            </div>
          `}
        ` : renderMode === 'order' ? html`
          <section class=${visibleOrderGame.phase === 'resolved' || visibleOrderGame.phase === 'timeout' ? 'question-card question-card-result order-card order-card-result' : 'question-card order-card order-card-active'} style=${{ '--category-color': CATEGORY_COLORS[orderQuestion?.category] || '#a9f36b' }} aria-live="polite">
            ${visibleOrderGame.phase === 'resolved' || visibleOrderGame.phase === 'timeout' ? html`
              <div class="result-showcase" role="status">
                <span class="result-icon" aria-hidden="true">${visibleOrderGame.phase === 'resolved' ? '😊' : '😢'}</span>
                <div class="result-kicker">${visibleOrderGame.phase === 'resolved' ? '¡ALGUIEN ACERTÓ!' : 'TIEMPO AGOTADO'}</div>
                <div class="result-label">PALABRA CORRECTA</div>
                <h1 class="result-answer">${visibleOrderGame.winner?.answer || orderQuestion?.answer || '—'}</h1>
                ${visibleOrderGame.phase === 'resolved' && visibleOrderGame.winner ? html`
                  <div class="result-details">
                    <strong class="result-winner" style=${nameStyleFor(visibleOrderGame.winner.addr)}>${nameFor(visibleOrderGame.winner.addr, visibleOrderGame.winner.name)}</strong>
                    <span>respondió en ${formatResponseTime(visibleOrderGame.winner.elapsedMs)}</span>
                    <b>${isSolo ? `+${visibleOrderGame.winner.points} pts locales · total ${playerScore}` : `+${visibleOrderGame.winner.points} pts`}</b>
                  </div>
                ` : html`<div class="result-details timeout-details">Nadie respondió a tiempo</div>`}
                <span class="next-round-note">Siguiente pregunta en 3 segundos</span>
              </div>
            ` : html`
              <div class="timer-block">
                <div class="timer-copy">
                  <span class="timer-label"><span class="timer-icon">◷</span> TIEMPO RESTANTE</span>
                  <strong class=${`timer-value ${remaining <= 15_000 ? 'timer-urgent' : ''}`}>${formatTime(remaining)}</strong>
                </div>
                <div class="timer-track"><span class=${`timer-fill ${remaining <= 15_000 ? 'timer-fill-urgent' : ''}`} style=${{ width: `${progress}%` }}></span></div>
                <div class="players-widget">
                  <button class="leaderboard-toggle players-toggle" type="button" aria-expanded=${playersOpen} aria-controls="order-players-popover" onClick=${() => setPlayersOpen((open) => !open)}>
                    <span>EN SALA</span><strong>${roomPlayers.length}</strong><span class=${`leaderboard-chevron ${playersOpen ? 'is-open' : ''}`} aria-hidden="true">⌄</span>
                  </button>
                  <section class="leaderboard-popover players-popover" id="order-players-popover" role="region" aria-label="Jugadores en la sala" hidden=${!playersOpen}>
                    <div class="score-heading"><span>JUGADORES EN SALA</span><span class="score-heading-icon">♟</span></div>
                    <div class="score-list">
                      ${roomPlayers.length ? roomPlayers.map((player, index) => html`
                        <div class="score-row room-player-row" key=${player.addr}>
                          <span class="rank-number">${index + 1}</span>
                          <button type="button" class="score-name profile-link" style=${nameStyleFor(player.addr)} onClick=${() => setProfilePlayer({ addr: player.addr, name: nameFor(player.addr, player.name || 'Jugador') })}>${nameFor(player.addr, player.name || 'Jugador')}${player.addr === session.selfAddr ? ' · tú' : ''}</button>
                        </div>
                      `) : html`<div class="empty-score">Aún no hay jugadores en la sala.</div>`}
                    </div>
                  </section>
                </div>
                <div class="leaderboard-widget">
                  <button class="leaderboard-toggle" type="button" aria-expanded=${leaderboardOpen} aria-controls="order-leaderboard-popover" onClick=${() => setLeaderboardOpen((open) => !open)}>
                    <span>TOP 10</span><span class=${`leaderboard-chevron ${leaderboardOpen ? 'is-open' : ''}`} aria-hidden="true">⌄</span>
                  </button>
                  <section class="leaderboard-popover" id="order-leaderboard-popover" role="region" aria-label="Clasificación top 10" hidden=${!leaderboardOpen}>
                    <div class="score-heading"><span>TOP 10 · PUNTOS ACUMULADOS</span><span class="score-heading-icon">◆</span></div>
                    <div class="score-list">${renderScores(10)}</div>
                    <div class="score-footnote">Puntos por ronda · máximo 100</div>
                  </section>
                </div>
              </div>
              <div class="question-content order-content">
                <div class="question-eyebrow">ORDENA LAS LETRAS PARA DESCUBRIR LA PALABRA</div>
                <div class="order-letters" aria-label="Letras desordenadas">
                  ${orderQuestion ? Array.from(orderQuestion.scrambled.toLocaleUpperCase('es-ES')).map((letter, index) => html`<span class="order-letter" key=${index}>${letter}</span>`) : html`<span class="word-feedback">Preparando palabra…</span>`}
                </div>
                ${orderHint ? html`<div class="word-hint" role="status"><span>PISTA</span><strong>Empieza por «${orderHint.toLocaleUpperCase('es-ES')}»</strong></div>` : html`<div class="word-hint-placeholder" aria-hidden="true"></div>`}
                <div class="word-feedback" role="status">${lateJoinActive ? 'Te unes en la próxima pregunta.' : orderMessage || (visibleOrderGame.lastGuess?.round === visibleOrderGame.round && now >= visibleOrderGame.lastGuess.at && now - visibleOrderGame.lastGuess.at < 10_000 ? html`<strong style=${nameStyleFor(visibleOrderGame.lastGuess.addr)}>${nameFor(visibleOrderGame.lastGuess.addr, visibleOrderGame.lastGuess.name)}</strong> no acertó; ¡sigue intentando!` : 'Ordena las letras y responde antes de que se agote el tiempo.')}</div>
              </div>
              <div class="solo-answer-stack">
                <form class="answer-form order-answer-form" onSubmit=${sendOrderAnswer}>
                  <input type="text" value=${orderDraft} maxlength="120" autocomplete="off" placeholder="Escribe la palabra…" aria-label="Tu respuesta" disabled=${lateJoinActive} onInput=${(event) => setOrderDraft(event.currentTarget.value)} />
                  <button type="submit" disabled=${!orderDraft.trim() || lateJoinActive}><span>↵</span> RESPONDER</button>
                </form>
                ${renderIsSolo && html`<button type="button" class="solo-skip-button" onClick=${passSoloQuestion}>PASAR PREGUNTA</button>`}
              </div>
            `}
          </section>
        ` : renderMode === 'word' ? html`
          <section class=${visibleWordGame.phase === 'resolved' || visibleWordGame.phase === 'timeout' ? 'question-card question-card-result word-card word-card-result' : 'question-card word-card word-card-active'} style=${{ '--category-color': CATEGORY_COLORS[wordQuestion?.category] || '#a9f36b' }} aria-live="polite">
            ${visibleWordGame.phase === 'resolved' || visibleWordGame.phase === 'timeout' ? html`
              <div class="result-showcase" role="status">
                <span class="result-icon" aria-hidden="true">${visibleWordGame.phase === 'resolved' ? '😊' : '😢'}</span>
                <div class="result-kicker">${visibleWordGame.phase === 'resolved' ? '¡ALGUIEN ACERTÓ!' : 'TIEMPO AGOTADO'}</div>
                <div class="result-label">RESPUESTA CORRECTA</div>
                <h1 class="result-answer">${visibleWordGame.winner?.answer || wordQuestion?.answer || '—'}</h1>
                ${visibleWordGame.phase === 'resolved' && visibleWordGame.winner ? html`
                  <div class="result-details">
                    <strong class="result-winner" style=${nameStyleFor(visibleWordGame.winner.addr)}>${nameFor(visibleWordGame.winner.addr, visibleWordGame.winner.name)}</strong>
                    <span>respondió en ${formatResponseTime(visibleWordGame.winner.elapsedMs)}</span>
                    <b>${isSolo ? `+${visibleWordGame.winner.points} pts locales · total ${playerScore}` : `+${visibleWordGame.winner.points} pts`}</b>
                  </div>
                ` : html`<div class="result-details timeout-details">Nadie respondió a tiempo</div>`}
                <span class="next-round-note">Siguiente pregunta en 3 segundos</span>
              </div>
            ` : html`
              <div class="timer-block">
                <div class="timer-copy">
                  <span class="timer-label"><span class="timer-icon">◷</span> TIEMPO RESTANTE</span>
                  <strong class=${`timer-value ${remaining <= 15_000 ? 'timer-urgent' : ''}`}>${formatTime(remaining)}</strong>
                </div>
                <div class="timer-track"><span class=${`timer-fill ${remaining <= 15_000 ? 'timer-fill-urgent' : ''}`} style=${{ width: `${progress}%` }}></span></div>
                <div class="players-widget">
                  <button class="leaderboard-toggle players-toggle" type="button" aria-expanded=${playersOpen} aria-controls="players-popover" onClick=${() => setPlayersOpen((open) => !open)}>
                    <span>EN SALA</span><strong>${roomPlayers.length}</strong><span class=${`leaderboard-chevron ${playersOpen ? 'is-open' : ''}`} aria-hidden="true">⌄</span>
                  </button>
                  <section class="leaderboard-popover players-popover" id="players-popover" role="region" aria-label="Jugadores en la sala" hidden=${!playersOpen}>
                    <div class="score-heading"><span>JUGADORES EN SALA</span><span class="score-heading-icon">♟</span></div>
                    <div class="score-list">
                      ${roomPlayers.length ? roomPlayers.map((player, index) => html`
                        <div class="score-row room-player-row" key=${player.addr}>
                          <span class="rank-number">${index + 1}</span>
                          <button type="button" class="score-name profile-link" style=${nameStyleFor(player.addr)} onClick=${() => setProfilePlayer({ addr: player.addr, name: nameFor(player.addr, player.name || 'Jugador') })}>${nameFor(player.addr, player.name || 'Jugador')}${player.addr === session.selfAddr ? ' · tú' : ''}</button>
                        </div>
                      `) : html`<div class="empty-score">Aún no hay jugadores en la sala.</div>`}
                    </div>
                  </section>
                </div>
                <div class="leaderboard-widget">
                  <button class="leaderboard-toggle" type="button" aria-expanded=${leaderboardOpen} aria-controls="leaderboard-popover" onClick=${() => setLeaderboardOpen((open) => !open)}>
                    <span>TOP 10</span><span class=${`leaderboard-chevron ${leaderboardOpen ? 'is-open' : ''}`} aria-hidden="true">⌄</span>
                  </button>
                  <section class="leaderboard-popover" id="leaderboard-popover" role="region" aria-label="Clasificación top 10" hidden=${!leaderboardOpen}>
                    <div class="score-heading"><span>TOP 10</span><span class="score-heading-icon">◆</span></div>
                    <div class="score-list">${renderScores(10)}</div>
                    <div class="score-footnote">Puntos por ronda · máximo 100</div>
                  </section>
                </div>
              </div>

              <div class="question-meta">
                <span class="category-pill">${wordQuestion?.category || 'Preparando la ronda'}</span>
              </div>

              <div class="question-content word-content">
                <div class="question-eyebrow">¿QUÉ PALABRA RELACIONA LAS TRES IMÁGENES?</div>
                <div class="word-clue-grid" aria-label="Tres imágenes como pistas">
                  ${wordQuestion ? wordQuestion.clues.map((symbol, index) => html`<${WordIllustration} symbol=${symbol} index=${index} key=${index} />`) : null}
                </div>
                ${wordHint ? html`<div class="word-hint" role="status"><span>PISTA</span><strong>Empieza por «${wordHint.toLocaleUpperCase('es-ES')}»</strong></div>` : html`<div class="word-hint-placeholder" aria-hidden="true"></div>`}
                <div class="word-feedback" role="status">${lateJoinActive ? 'Te unes en la próxima pregunta.' : wordMessage || (visibleWordGame.lastGuess?.round === visibleWordGame.round ? html`<strong style=${nameStyleFor(visibleWordGame.lastGuess.addr)}>${nameFor(visibleWordGame.lastGuess.addr, visibleWordGame.lastGuess.name)}</strong> no acertó; ¡sigue intentando!` : 'Responde antes de que se agote el tiempo.')}</div>
              </div>

              <div class="solo-answer-stack">
                <form class="answer-form word-answer-form" onSubmit=${sendWordAnswer}>
                  <input type="text" value=${wordDraft} maxlength="120" autocomplete="off" placeholder="Escribe la palabra…" aria-label="Tu respuesta" disabled=${lateJoinActive} onInput=${(event) => setWordDraft(event.currentTarget.value)} />
                  <button type="submit" disabled=${!wordDraft.trim() || lateJoinActive}><span>↵</span> ADIVINAR</button>
                </form>
                ${renderIsSolo && html`<button type="button" class="solo-skip-button" onClick=${passSoloQuestion}>PASAR PREGUNTA</button>`}
              </div>
            `}
          </section>
        ` : html`
        <section class=${showingResult ? 'question-card question-card-result' : `question-card ${currentGame.phase === 'active' ? 'question-card-active' : ''}`} style=${{ '--category-color': CATEGORY_COLORS[question?.category] || '#a9f36b' }} aria-live="polite">
          ${showingResult ? html`
            <div class="result-showcase" role="status">
              <span class="result-icon" aria-hidden="true">${currentGame.phase === 'resolved' ? '😊' : '😢'}</span>
              <div class="result-kicker">${currentGame.phase === 'resolved' ? '¡ALGUIEN ACERTÓ!' : 'TIEMPO AGOTADO'}</div>
              <div class="result-label">RESPUESTA CORRECTA</div>
              <h1 class="result-answer">${renderMode === 'choice' && question ? html`<span class="result-answer-letter">${String.fromCharCode(65 + question.correctIndex)}.</span> ` : null}${currentGame.winner?.answer || question?.answer || '—'}</h1>
              ${currentGame.phase === 'resolved' && currentGame.winner ? html`
                <div class="result-details">
                  <strong class="result-winner" style=${nameStyleFor(currentGame.winner.addr)}>${nameFor(currentGame.winner.addr, currentGame.winner.name)}</strong>
                  <span>respondió en ${formatResponseTime(currentGame.winner.elapsedMs)}</span>
                  <b>${renderIsSolo || renderOfflineWritten ? `+${currentGame.winner.points} pts locales · total ${playerScore}` : `+${currentGame.winner.points} pts`}</b>
                </div>
              ` : html`<div class="result-details timeout-details">Nadie respondió a tiempo</div>`}
              <span class="next-round-note">Siguiente pregunta en 5 segundos</span>
            </div>
          ` : html`
          <div class="timer-block">
            <div class="timer-copy">
              <span class="timer-label"><span class="timer-icon">◷</span> TIEMPO RESTANTE</span>
              <strong class=${`timer-value ${remaining <= 15_000 && currentGame.phase === 'active' ? 'timer-urgent' : ''}`}>${currentGame.phase === 'active' ? formatTime(remaining) : '--:--'}</strong>
            </div>
            <div class="timer-track"><span class=${`timer-fill ${remaining <= 15_000 && currentGame.phase === 'active' ? 'timer-fill-urgent' : ''}`} style=${{ width: `${currentGame.phase === 'active' ? progress : 100}%` }}></span></div>
            <div class="players-widget">
              <button class="leaderboard-toggle players-toggle" type="button" aria-expanded=${playersOpen} aria-controls="players-popover" onClick=${() => setPlayersOpen((open) => !open)}>
                <span>EN SALA</span><strong>${roomPlayers.length}</strong><span class=${`leaderboard-chevron ${playersOpen ? 'is-open' : ''}`} aria-hidden="true">⌄</span>
              </button>
              <section class="leaderboard-popover players-popover" id="players-popover" role="region" aria-label="Jugadores en la sala" hidden=${!playersOpen}>
                <div class="score-heading"><span>JUGADORES EN SALA</span><span class="score-heading-icon">♟</span></div>
                <div class="score-list">
                  ${roomPlayers.length ? roomPlayers.map((player, index) => html`
                    <div class="score-row room-player-row" key=${player.addr}>
                      <span class="rank-number">${index + 1}</span>
                      <button type="button" class="score-name profile-link" style=${nameStyleFor(player.addr)} title=${`Ver perfil de ${nameFor(player.addr, player.name || 'Jugador')}`} onClick=${() => setProfilePlayer({ addr: player.addr, name: nameFor(player.addr, player.name || 'Jugador') })}>${nameFor(player.addr, player.name || 'Jugador')}${player.addr === session.selfAddr ? ' · tú' : ''}</button>
                    </div>
                  `) : html`<div class="empty-score">Aún no hay jugadores en la sala.</div>`}
                </div>
              </section>
            </div>
            <div class="leaderboard-widget">
              <button class="leaderboard-toggle" type="button" aria-expanded=${leaderboardOpen} aria-controls="leaderboard-popover" onClick=${() => setLeaderboardOpen((open) => !open)}>
                <span>TOP 10</span><span class=${`leaderboard-chevron ${leaderboardOpen ? 'is-open' : ''}`} aria-hidden="true">⌄</span>
              </button>
              <section class="leaderboard-popover" id="leaderboard-popover" role="region" aria-label="Clasificación top 10" hidden=${!leaderboardOpen}>
                <div class="score-heading"><span>TOP 10 · PUNTOS ACUMULADOS</span><span class="score-heading-icon">◆</span></div>
                <div class="score-list">${renderScores(10)}</div>
                <div class="score-footnote">Puntos acumulados · máximo 100 por acierto</div>
              </section>
            </div>
          </div>

          <div class="question-meta">
            <span class="category-pill">${question?.category || 'Preparando la ronda'}</span>
            
          </div>

          <div class="question-content">
            <div class="question-eyebrow" hidden=${isSolo && currentGame.phase === 'active'}>${currentGame.phase === 'active' ? 'EL PRIMERO EN ACERTAR GANA' : currentGame.phase === 'resolved' ? '¡RESPUESTA CORRECTA!' : 'FIN DEL TIEMPO'}</div>
            <h1>${question ? question.prompt : 'Cargando trivia…'}</h1>
            ${renderMode === 'written' && currentGame.phase === 'active' && question ? html`
              <div class="written-answer-mask" aria-label="Respuesta oculta">
                <span class="written-mask-label">PISTAS</span>
                <strong>${maskAnswer(question.answer, revealedLetters)}</strong>
              </div>
            ` : null}
            ${renderMode === 'choice' && currentGame.phase === 'active' && question ? html`
              <div class="choice-list" role="group" aria-label="Opciones de respuesta">
                ${question.options.map((option, index) => html`
                  <button type="button" class=${`choice-option ${currentGame.guesses.some((guess) => !guess.correct && guess.answer === option) ? 'choice-option-incorrect' : ''}`} disabled=${lateJoinActive} onClick=${() => sendAnswer(index)} key=${index}>
                    <span class="choice-letter">${String.fromCharCode(65 + index)}</span>
                    <span class="choice-copy">${option}</span>
                  </button>
                `)}
              </div>
            ` : null}
          </div>

          ${currentGame.phase === 'active' && renderMode === 'written' ? answerStream : null}

          ${currentGame.phase === 'active' && renderMode === 'written' ? html`
            <div class="solo-answer-stack">
              <form class="answer-form" onSubmit=${sendWrittenAnswer}>
                <input type="text" value=${writtenDraft} maxlength="120" autocomplete="off" placeholder="Escribe tu respuesta…" aria-label="Tu respuesta" disabled=${lateJoinActive} onInput=${(event) => setWrittenDraft(event.currentTarget.value)} />
                <button type="submit" disabled=${!writtenDraft.trim() || lateJoinActive}><span>↵</span> RESPONDER</button>
              </form>
              ${renderIsSolo && html`<button type="button" class="solo-skip-button" onClick=${passSoloQuestion}>PASAR PREGUNTA</button>`}
            </div>
          ` : currentGame.phase === 'active' ? html`
            <div class="solo-answer-stack">
              <div class="choice-status" role="status">${lateJoinActive ? 'Te unes en la próxima pregunta.' : localMessage || (renderMode === 'written' ? 'Escribe tu respuesta antes de que se agote el tiempo.' : 'Elige una opción · sin pistas')}</div>
              ${renderIsSolo && html`<button type="button" class="solo-skip-button" onClick=${passSoloQuestion}>PASAR PREGUNTA</button>`}
            </div>
          ` : html`
            <div class=${`round-result ${currentGame.phase === 'resolved' ? 'result-win' : currentGame.phase === 'timeout' ? 'result-timeout' : ''}`}>
              ${currentGame.phase === 'resolved' && currentGame.winner
                ? html`<span><strong>${currentGame.winner.name}</strong> acertó en ${formatResponseTime(currentGame.winner.elapsedMs)}</span><b>+${currentGame.winner.points} pts</b>`
                : currentGame.phase === 'timeout'
                  ? html`<span>Nadie acertó a tiempo</span><b>+0 pts</b>`
                  : html`<span>Buscando la siguiente pregunta…</span><b> </b>`}
            </div>
          `}

          <div class="feedback-line">
            ${localMessage ? html`<span class="feedback-local">${localMessage}</span>` : lateJoinActive ? html`<span>Te unes en la próxima pregunta.</span>` : currentGame.phase === 'active' && currentGame.lastGuess?.round === currentGame.round
              ? html`<span><strong>${nameFor(currentGame.lastGuess.addr, currentGame.lastGuess.name)}</strong> falló; ¡todavía hay tiempo!</span>`
              : currentGame.phase === 'active' ? html`<span>Acertar rápido puede darte hasta <strong>100 puntos</strong>.</span>`
              : currentGame.phase === 'resolved' && isSolo ? html`<span>Puntos locales acumulados: <strong>${playerScore} pts</strong></span>`
              : currentGame.phase === 'resolved' ? html`<span>Tu puntuación: <strong>${playerScore} pts</strong></span>`
              : currentGame.phase === 'timeout' && isSolo ? html`<span>Puntos locales acumulados: <strong>${playerScore} pts</strong></span>`
              : currentGame.phase === 'timeout' ? html`<span>Tu puntuación: <strong>${playerScore} pts</strong></span>`
              : html`<span>Primera respuesta correcta: hasta 100 puntos</span>`}
          </div>
          `}
        </section>
        `}
      </div>

      <${HowToPlay} mode=${renderMode} solo=${renderIsSolo} />
      </div>
      `}
      ${radioListening && renderMode !== 'radio' && html`
        <aside class="radio-persistent-listening" role="status" aria-live="polite">
          <span><i aria-hidden="true"></i> ESCUCHANDO RADIO</span>
          <button type="button" onClick=${() => setRadioListening(false)}>DEJAR DE ESCUCHAR</button>
        </aside>
      `}

      ${adminAccessOpen && (hasEntered || needsEntry) && html`
        <div class="admin-access-backdrop" role="presentation" onClick=${(event) => { if (event.target === event.currentTarget) { setAdminAccessOpen(false); setAdminAccessNotice(''); setAdminAccessKeyDraft(''); setAdminAccessKeyConfirmDraft(''); } }}>
          <section class="admin-access-dialog" role="dialog" aria-modal="true" aria-labelledby="admin-access-title" onClick=${(event) => event.stopPropagation()}>
            <button type="button" class="admin-access-close" aria-label="Cerrar solicitud de administración" onClick=${() => { setAdminAccessOpen(false); setAdminAccessNotice(''); }}>×</button>
            <span class="admin-access-kicker">ADMINISTRACIÓN COMPARTIDA</span>
            <h2 id="admin-access-title">Acceso de admin</h2>
            <p>${canBootstrapOfficialAdmin ? 'REGISTRO INICIAL DE ADMIN · Solo hazlo ahora, antes de compartir la app. Crea una sola vez el perfil P@nd@S con su clave de entrada de 8 caracteres y una clave secreta de admin que solo tú conozcas; el primer registro válido ocupa el puesto único de admin de esta sala.' : 'Solo el perfil P@nd@S puede ser administrador. Identifícate con el nombre P@nd@S y su clave de entrada de 8 caracteres; además, introduce la clave secreta de admin. Si no existe una credencial segura, no se puede reclamar el admin solo con el nombre.'}</p>
            <form class="admin-access-form" onSubmit=${requestAdminAccess}>
              <input type="text" maxlength="24" autocomplete="username" placeholder="Nombre de usuario" aria-label="Nombre de usuario de admin" value=${adminAccessNameDraft} onInput=${(event) => { setAdminAccessNameDraft(event.currentTarget.value); setAdminAccessNotice(''); }} />
              <input type="password" maxlength="8" autocomplete="current-password" placeholder="CLAVE DE ENTRADA DE P@nd@S · 8" aria-label="Clave de entrada del perfil P@nd@S" value=${adminAccessProfileKeyDraft} onInput=${(event) => { setAdminAccessProfileKeyDraft(event.currentTarget.value.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 8)); setAdminAccessNotice(''); }} />
              <input type="password" minlength=${ADMIN_SECRET_MIN_LENGTH} maxlength=${ADMIN_SECRET_MAX_LENGTH} autocomplete="current-password" placeholder=${goldPure.adminCredential ? 'CLAVE SECRETA DE ADMIN' : 'CREA UNA CLAVE SECRETA'} aria-label="Clave secreta de admin" value=${adminAccessKeyDraft} onInput=${(event) => { setAdminAccessKeyDraft(event.currentTarget.value); setAdminAccessNotice(''); }} />
              ${!goldPure.adminCredential && html`<input type="password" minlength=${ADMIN_SECRET_MIN_LENGTH} maxlength=${ADMIN_SECRET_MAX_LENGTH} autocomplete="new-password" placeholder="REPITE LA CLAVE SECRETA" aria-label="Repite la clave secreta de admin" value=${adminAccessKeyConfirmDraft} onInput=${(event) => { setAdminAccessKeyConfirmDraft(event.currentTarget.value); setAdminAccessNotice(''); }} />`}
              <span class="admin-access-notice" role="status">${adminAccessNotice || ((goldPure.adminRequests || []).some((request) => request.addr === session.selfAddr) ? 'Solicitud enviada. Espera a que un admin la apruebe.' : '')}</span>
              <div class="admin-access-actions">
                <button type="button" class="admin-access-secondary" onClick=${() => { setAdminAccessOpen(false); setAdminAccessKeyDraft(''); setAdminAccessKeyConfirmDraft(''); setAdminAccessNotice(''); }}>CANCELAR</button>
                <button type="submit" class="admin-access-primary" disabled=${!session.selfAddr || normalizeProfileName(adminAccessNameDraft) !== normalizeProfileName(OFFICIAL_ADMIN_NICK) || !claveValida(adminAccessProfileKeyDraft) || !validAdminSecret(adminAccessKeyDraft) || (Number(goldPure.adminLoginAttempts?.[session.selfAddr]?.lockedUntil) || 0) > Date.now() || (!goldPure.adminCredential && adminAccessKeyConfirmDraft !== adminAccessKeyDraft)}>${canBootstrapOfficialAdmin ? 'REGISTRAR P@nd@S COMO ADMIN' : goldPure.adminCredential ? 'IDENTIFICARME COMO ADMIN' : 'CONFIGURAR CLAVE Y ENTRAR'}</button>
              </div>
            </form>
          </section>
        </div>
      `}
      ${adminPanelOpen && isAppAdmin && html`
        <div class="admin-access-backdrop" role="presentation" onClick=${(event) => { if (event.target === event.currentTarget) setAdminPanelOpen(false); }}>
          <section class="admin-access-dialog admin-panel-dialog" role="dialog" aria-modal="true" aria-labelledby="admin-panel-title" onClick=${(event) => event.stopPropagation()}>
            <button type="button" class="admin-access-close" aria-label="Cerrar ventana de administración" onClick=${() => setAdminPanelOpen(false)}>×</button>
            <span class="admin-access-kicker">ADMINISTRACIÓN COMPARTIDA</span>
            <h2 id="admin-panel-title">Acceso activo en esta sala</h2>
            <p>${goldPure.primaryAdmin === session.selfAddr ? 'Este dispositivo es el admin principal de la sala.' : 'Este dispositivo fue aprobado por un admin de la sala.'}</p>
            ${isSharedAppAdministrator(goldPure, session.selfAddr) && html`<form class="admin-access-form" onSubmit=${saveAdminKey}>
              <strong>CAMBIAR CLAVE SECRETA DE ADMIN</strong>
              <input type="password" minlength=${ADMIN_SECRET_MIN_LENGTH} maxlength=${ADMIN_SECRET_MAX_LENGTH} autocomplete="current-password" placeholder="Clave secreta actual" aria-label="Clave secreta actual de admin" value=${adminCurrentSecretDraft} onInput=${(event) => { setAdminCurrentSecretDraft(event.currentTarget.value); setAdminKeyNotice(''); }} />
              <input type="password" minlength=${ADMIN_SECRET_MIN_LENGTH} maxlength=${ADMIN_SECRET_MAX_LENGTH} autocomplete="new-password" placeholder="Nueva clave secreta (8–96 caracteres)" aria-label="Nueva clave secreta de admin" value=${adminKeyDraft} onInput=${(event) => { setAdminKeyDraft(event.currentTarget.value); setAdminKeyNotice(''); }} />
              <input type="password" minlength=${ADMIN_SECRET_MIN_LENGTH} maxlength=${ADMIN_SECRET_MAX_LENGTH} autocomplete="new-password" placeholder="Repite la nueva clave" aria-label="Repite la nueva clave secreta de admin" value=${adminKeyConfirmDraft} onInput=${(event) => { setAdminKeyConfirmDraft(event.currentTarget.value); setAdminKeyNotice(''); }} />
              <span class="admin-access-notice" role="status">${adminKeyNotice || 'La clave cifra una clave privada; no se publica en el historial compartido.'}</span>
              <div class="admin-access-actions"><button type="submit" class="admin-access-primary">CAMBIAR CLAVE</button></div>
            </form>`}
            <section class="profile-admin-backup admin-profile-backup" aria-label="Respaldo de perfiles, puntos y artículos">
              <strong>RESPALDO PARA ACTUALIZAR EL XDC</strong>
              <p>Descarga o copia el respaldo en la versión actual y luego impórtalo desde una sesión admin verificada en la nueva versión. El archivo contiene datos sensibles: consérvalo en un lugar seguro.</p>
              <div class="profile-admin-backup-actions">
                <button type="button" onClick=${exportProfileDataBackup}>PREPARAR DESCARGA</button>
                <button type="button" onClick=${copyProfileBackupText}>COPIAR RESPALDO</button>
                <label class="profile-admin-backup-file-label">${profileBackupImporting ? 'IMPORTANDO…' : 'IMPORTAR RESPALDO'}
                  <input type="file" accept="application/json,.json" aria-label="Seleccionar archivo de respaldo de la app" disabled=${profileBackupImporting} onChange=${importProfileDataBackup} />
                </label>
              </div>
              ${profileBackupDownload && html`<a class="profile-admin-backup-download" href=${profileBackupDownload.url} download=${profileBackupDownload.fileName}>DESCARGAR ARCHIVO JSON</a>`}
              ${profileBackupText && html`<label class="profile-admin-backup-json-label" for="admin-profile-backup-json">RESPALDO JSON · selecciona y copia</label><textarea id="admin-profile-backup-json" class="profile-admin-backup-json" readonly rows="5" value=${profileBackupText} onFocus=${(event) => event.currentTarget.select()} aria-label="Texto JSON del respaldo"></textarea>`}
              <span class="profile-admin-backup-status" role="status">${profileBackupNotice || 'La importación fusiona los perfiles, puntos e inventarios respaldados con los datos de esta sala.'}</span>
            </section>
            <section class="admin-player-profiles" aria-label="Cupo de prueba" hidden>
              <strong>Ver cupo: ${trialRegistrationCount} / ${MAX_REGISTRADOS}</strong>
              <p>Personas registradas con perfiles únicos. Liberar un cupo elimina el perfil seleccionado; las puntuaciones de los juegos se conservan.</p>
              <div class="admin-trial-registrants" aria-label="Lista de personas registradas">
                ${trialRegistrations.length ? trialRegistrations.map((entry, index) => html`
                  <div class="admin-trial-registrant" key=${entry.profileId}>
                    <b>${index + 1}.</b><span>${entry.name || goldPure.appProfiles?.[entry.profileId]?.name || 'Perfil'}</span>
                  </div>
                `) : html`<span class="admin-access-note">Todavía no hay personas registradas.</span>`}
              </div>
              <label for="admin-delete-profile-select">Elegir a quién retirar del cupo</label>
              <select id="admin-delete-profile-select" value=${adminDeleteProfileId} onChange=${(event) => {
                setAdminDeleteProfileId(event.currentTarget.value);
                setAdminDeleteConfirmId('');
                setAdminDeleteNotice('');
              }}>
                <option value="">Elige una persona</option>
                ${trialRegistrations
                  .filter((entry) => !Object.entries(goldPure.profileByAddr || {}).some(([addr, linkedId]) => (
                    linkedId === entry.profileId && isSharedAppAdministrator(goldPure, addr)
                  )))
                  .map((entry) => html`<option value=${entry.profileId} key=${entry.profileId}>${entry.name || 'Perfil'}</option>`)}
              </select>
              ${adminDeleteProfileId && goldPure.trialRegistrations?.[adminDeleteProfileId] && html`
                ${adminDeleteConfirmId === adminDeleteProfileId ? html`
                  <div class="admin-player-delete-confirm" role="group" aria-label="Confirmar liberación de cupo">
                    <span>¿Liberar el cupo de <strong>${goldPure.trialRegistrations[adminDeleteProfileId].name || 'esta persona'}</strong>? Se quitarán sus credenciales de esta prueba; los puntos de los juegos se conservarán.</span>
                    <div>
                      <button type="button" class="admin-access-secondary" onClick=${() => setAdminDeleteConfirmId('')}>CANCELAR</button>
                      <button type="button" class="admin-access-primary" onClick=${() => {
                        const profileId = adminDeleteProfileId;
                        try {
                          session.send({ type: 'adminReleaseTrialSeat', profileId });
                          setAdminDeleteNotice('Solicitud para liberar el cupo enviada.');
                          setAdminDeleteProfileId('');
                          setAdminDeleteConfirmId('');
                        } catch {
                          setAdminDeleteNotice('No se pudo liberar el cupo. Inténtalo de nuevo.');
                        }
                      }}>CONFIRMAR LIBERAR CUPO</button>
                    </div>
                  </div>
                ` : html`<button type="button" class="admin-access-secondary admin-release-seat-button" onClick=${() => {
                  setAdminDeleteConfirmId(adminDeleteProfileId);
                  setAdminDeleteNotice('');
                }}>LIBERAR UN CUPO</button>`}
              `}
              <span class="admin-access-note" role="status">${adminDeleteNotice}</span>
              <div class="admin-clear-trial-actions">
                ${adminClearTrialConfirm ? html`
                  <div class="admin-player-delete-confirm" role="group" aria-label="Confirmar borrado de toda la prueba">
                    <span>Se quitarán todos los perfiles y registros de prueba. Las puntuaciones y el estado de los juegos no se modificarán.</span>
                    <div>
                      <button type="button" class="admin-access-secondary" onClick=${() => setAdminClearTrialConfirm(false)}>CANCELAR</button>
                      <button type="button" class="admin-access-primary" onClick=${() => {
                        try {
                          session.send({ type: 'adminClearTrial' });
                          setAdminClearTrialConfirm(false);
                          setAdminDeleteProfileId('');
                          setAdminDeleteConfirmId('');
                          setAdminClearTrialNotice('Borrado de registros enviado a la sala.');
                        } catch {
                          setAdminClearTrialNotice('No se pudo borrar la prueba. Inténtalo de nuevo.');
                        }
                      }}>CONFIRMAR BORRADO</button>
                    </div>
                  </div>
                ` : html`<button type="button" class="admin-access-primary admin-clear-trial-button" onClick=${() => { setAdminClearTrialNotice(''); setAdminClearTrialConfirm(true); }}>BORRAR TODA LA PRUEBA</button>`}
                <span class="admin-access-note" role="status">${adminClearTrialNotice}</span>
              </div>
            </section>
            <span class="admin-access-notice" role="status">${adminAccessNotice}</span>
            <div class="admin-access-actions">
              <button type="button" class="admin-access-primary admin-panel-exit-button" onClick=${exitAdminMode}>SALIR DE ADMIN</button>
            </div>
          </section>
        </div>
      `}
      ${adminRequestPrompt && isAppAdmin && html`
        <div class="admin-access-backdrop" role="presentation" onClick=${(event) => { if (event.target === event.currentTarget) setAdminRequestPrompt(null); }}>
          <section class="admin-access-dialog admin-request-dialog" role="dialog" aria-modal="true" aria-labelledby="admin-request-title" onClick=${(event) => event.stopPropagation()}>
            <button type="button" class="admin-access-close" aria-label="Cerrar aviso de solicitud" onClick=${() => setAdminRequestPrompt(null)}>×</button>
            <span class="admin-access-kicker">SOLICITUD DE ADMIN</span>
            <h2 id="admin-request-title">¿Aceptar a este dispositivo como admin?</h2>
            <p><strong>${nameFor(adminRequestPrompt.addr, adminRequestPrompt.name)}</strong> solicita acceso administrativo para esta sala.</p>
            <code class="admin-request-address">${adminRequestPrompt.addr}</code>
            <div class="admin-access-actions">
              <button type="button" class="admin-access-secondary" onClick=${() => rejectAdminRequest(adminRequestPrompt)}>RECHAZAR</button>
              <button type="button" class="admin-access-primary" onClick=${() => approveAdminRequest(adminRequestPrompt)}>ACEPTAR</button>
            </div>
          </section>
        </div>
      `}
      ${needsEntry && html`
        <div class="modal-backdrop entry-name-backdrop" role="presentation">
          <section class="reset-dialog entry-name-dialog" role="dialog" aria-modal="true" aria-labelledby="entry-name-title" onClick=${(event) => event.stopPropagation()}>
            <span class="dialog-mark" aria-hidden="true">✦</span>
            <h2 id="entry-name-title">${entryMode === 'create' ? 'Crea tu perfil' : 'Recupera tu perfil'}</h2>
            <p>${entryMode === 'create' ? 'Crea un perfil compartido con tu nombre y una clave de 8 caracteres. Podrás recuperarlo en otro dispositivo.' : legacyPinUpdateRequired ? `Este perfil usa una clave anterior de ${legacyPinLength} cifras. Verifícala y actualízala ahora a una clave de 8 caracteres.` : 'Escribe exactamente el nombre de tu perfil y su clave de 8 caracteres para recuperar tus datos compartidos.'}</p>
            <div class="entry-profile-mode" role="group" aria-label="Crear o recuperar perfil">
              <button type="button" class=${entryMode === 'recover' ? 'is-active' : ''} aria-pressed=${entryMode === 'recover'} onClick=${() => { setEntryMode('recover'); setEntryNotice(''); setEntryKeyDraft(''); setEntryNewPinDraft(''); setEntryNewPinConfirmDraft(''); }}>YA TENGO PERFIL</button>
              <button type="button" class=${entryMode === 'create' ? 'is-active' : ''} aria-pressed=${entryMode === 'create'} onClick=${() => { setEntryMode('create'); setEntryNotice(''); setEntryKeyDraft(''); setEntryNewPinDraft(''); setEntryNewPinConfirmDraft(''); }}>CREAR PERFIL</button>
            </div>
            <form class="entry-name-form" onSubmit=${enterApp}>
              <input ref=${entryNameInputRef} type="text" maxlength="24" autocomplete="nickname" placeholder="Escribe tu nombre" aria-label="Escribe tu nombre" required value=${entryNameDraft} onPointerDown=${(event) => { event.stopPropagation(); event.currentTarget.focus(); }} onClick=${(event) => event.currentTarget.focus()} onInput=${(event) => { setEntryNameDraft(event.currentTarget.value); setEntryKeyDraft(''); setEntryNewPinDraft(''); setEntryNewPinConfirmDraft(''); setEntryNotice(''); }} />
              <input type="password" inputmode=${legacyPinUpdateRequired ? 'numeric' : 'text'} pattern=${legacyPinUpdateRequired ? `[0-9]{${legacyPinLength}}` : '[A-Za-z0-9_-]{8}'} maxlength=${legacyPinUpdateRequired ? legacyPinLength : 8} autocomplete=${entryMode === 'create' ? 'new-password' : 'current-password'} placeholder=${legacyPinUpdateRequired ? `PIN anterior de ${legacyPinLength} cifras` : 'CLAVE DE 8'} aria-label=${legacyPinUpdateRequired ? `PIN anterior de ${legacyPinLength} cifras del perfil` : 'Clave de 8 caracteres del perfil'} required value=${entryKeyDraft} onInput=${(event) => { const value = event.currentTarget.value; setEntryKeyDraft(legacyPinUpdateRequired ? value.replace(/[^0-9]/g, '').slice(0, legacyPinLength) : value.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 8)); setEntryNotice(''); }} />
              ${legacyPinUpdateRequired && html`
                <input type="password" inputmode="text" pattern="[A-Za-z0-9_-]{8}" maxlength="8" autocomplete="new-password" placeholder="Clave nueva de 8" aria-label="Clave nueva de 8 caracteres" required value=${entryNewPinDraft} onInput=${(event) => { setEntryNewPinDraft(event.currentTarget.value.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 8)); setEntryNotice(''); }} />
                <input type="password" inputmode="text" pattern="[A-Za-z0-9_-]{8}" maxlength="8" autocomplete="new-password" placeholder="Repite la clave nueva" aria-label="Repite la clave nueva de 8 caracteres" required value=${entryNewPinConfirmDraft} onInput=${(event) => { setEntryNewPinConfirmDraft(event.currentTarget.value.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 8)); setEntryNotice(''); }} />
              `}
              ${entryMode === 'create' && !appRegistration && html`<details class="entry-inviter-details">
                <summary>¿Tienes un ID de invitación? (opcional)</summary>
                <div class="entry-inviter-fields">
                  <label>ID que te compartió quien te invitó
                    <input type="text" maxlength="40" autocomplete="off" placeholder="Ingresa el ID de invitación" aria-label="ID de invitación de la app, opcional" value=${entryInviteIdDraft} onInput=${(event) => { setEntryInviteIdDraft(event.currentTarget.value.toUpperCase()); setEntryNotice(''); }} />
                  </label>
                  <small>Usa el ID de invitación de la app que recibiste previamente. Es opcional y solo se puede aplicar al registrarte.</small>
                </div>
              </details>`}
              <small class="entry-name-note">Usa una clave de juego, no uses la clave de tu banco ni de tu celular.</small>
              <button type="submit" class="entry-enter-button" disabled=${!entryNameDraft.trim() || (legacyPinUpdateRequired ? entryKeyDraft.length !== legacyPinLength || !claveValida(entryNewPinDraft) || entryNewPinConfirmDraft !== entryNewPinDraft : !claveValida(entryKeyDraft))}>${entryMode === 'create' ? 'CREAR PERFIL' : legacyPinUpdateRequired ? 'ACTUALIZAR CLAVE Y RECUPERAR' : 'RECUPERAR PERFIL'}</button>
              <button type="button" class="entry-local-button" disabled=${entryNameDraft.trim().length < 2} onClick=${enterOfflineSolo}>ENTRAR EN MODO LOCAL · SOLO</button>
            </form>
            ${false && officialAdminCanRecover && html`
              <section class="entry-admin-recovery" aria-label="Recuperar acceso administrativo de P@nd@S">
                <div class="entry-admin-recovery-heading">
                  <strong>ACCESO ADMIN DE P@nd@S</strong>
                  <span>Si ya tienes la clave secreta de admin, puedes recuperar el perfil desde aquí.</span>
                </div>
                ${!adminRecoveryOpen ? html`
                  <button type="button" class="entry-admin-recovery-toggle" aria-expanded="false" onClick=${() => { setAdminRecoveryOpen(true); setAdminRecoveryNotice(''); }}>
                    RECUPERAR Y VERIFICAR ADMIN
                  </button>
                ` : html`
                  <form class="entry-admin-recovery-form" onSubmit=${recoverOfficialAdminProfile}>
                    <label>CLAVE SECRETA DE ADMIN
                      <input type="password" minlength=${ADMIN_SECRET_MIN_LENGTH} maxlength=${ADMIN_SECRET_MAX_LENGTH} autocomplete="current-password" value=${adminRecoverySecretDraft} onInput=${(event) => { setAdminRecoverySecretDraft(event.currentTarget.value); setAdminRecoveryNotice(''); }} />
                    </label>
                    <label>NUEVA CLAVE DE ENTRADA · 8 CARACTERES
                      <input type="password" maxlength="8" autocomplete="new-password" value=${adminRecoveryNewKeyDraft} onInput=${(event) => { setAdminRecoveryNewKeyDraft(event.currentTarget.value.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 8)); setAdminRecoveryNotice(''); }} />
                    </label>
                    <label>REPITE LA NUEVA CLAVE
                      <input type="password" maxlength="8" autocomplete="new-password" value=${adminRecoveryConfirmDraft} onInput=${(event) => { setAdminRecoveryConfirmDraft(event.currentTarget.value.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 8)); setAdminRecoveryNotice(''); }} />
                    </label>
                    <span class="entry-admin-recovery-notice" role="status">${adminRecoveryNotice || 'La clave secreta verifica el acceso admin; la nueva clave servirá para entrar como P@nd@S.'}</span>
                    <div class="entry-admin-recovery-actions">
                      <button type="button" class="entry-admin-recovery-cancel" onClick=${() => { setAdminRecoveryOpen(false); setAdminRecoverySecretDraft(''); setAdminRecoveryNewKeyDraft(''); setAdminRecoveryConfirmDraft(''); setAdminRecoveryNotice(''); }}>VOLVER</button>
                      <button type="submit" class="entry-admin-recovery-submit" disabled=${!validAdminSecret(adminRecoverySecretDraft) || !claveValida(adminRecoveryNewKeyDraft) || adminRecoveryNewKeyDraft !== adminRecoveryConfirmDraft}>RECUPERAR Y ACTIVAR</button>
                    </div>
                  </form>
                `}
              </section>
            `}
            <label class="entry-remember-option">
              <input type="checkbox" checked=${rememberEntryCredentials} onChange=${(event) => {
                const enabled = event.currentTarget.checked;
                setRememberEntryCredentials(enabled);
                if (!enabled) clearRememberedEntryCredential();
              }} />
              <span><strong>Recordar mi nick y clave en este dispositivo</strong><small>Se guardan localmente, no se comparten con la sala. Al volver se intentará entrar automáticamente desde esta misma conversación; desmárcalo en un dispositivo compartido.</small></span>
            </label>
            <span class="entry-name-notice" role="status">${entryNotice}</span>
          </section>
        </div>
      `}
      ${pendingGame && html`
        <div class="modal-backdrop game-entry-backdrop" onClick=${(event) => { if (event.target === event.currentTarget) setPendingGame(''); }}>
          <section class="reset-dialog game-entry-dialog" role="dialog" aria-modal="true" aria-labelledby="game-entry-title" onClick=${(event) => event.stopPropagation()}>
            <span class="dialog-mark" aria-hidden="true">▶</span>
            <h2 id="game-entry-title">¿Cómo quieres jugar?</h2>
            <p>${pendingGame === 'radio' ? 'Un Chin de Radio es una sala compartida: pide canciones escribiendo “pido, tema, artista” y conversa con quienes estén en sala.' : `${pendingGame === 'written' ? 'Trivia escrita' : pendingGame === 'word' ? 'Adivina la palabra' : pendingGame === 'order' ? 'Ordena la palabra' : pendingGame === 'simon' ? 'Simón dice. Solo juegan dos personas; la máquina no interviene. Quien gana el dado elige colores, números o palabras. Jugador 1 inicia con una tecla; luego cada jugador repite la secuencia completa y añade una tecla en su turno. Cada turno dispone de 15 segundos y los resultados se muestran durante 5 segundos.' : pendingGame === 'stop' ? 'STOP. En sala juegan hasta cinco personas; en solitario completas categorías por tu cuenta en una partida local.' : pendingGame === 'poker' ? 'Póker. En sala juegan hasta cuatro personas; cada una empieza con 500 puntos. En solitario juegas contra la máquina. Los puntos ganados cuentan para el progreso general de insignias; no hay una meta de fichas para ganar oro.' : pendingGame === 'billiards' ? 'Billar. En sala juegan dos personas: ambos lanzan el dado; quien saque más elige primero rojo, azul, verde o amarillo, y el rival elige un color distinto. Quien gana el dado comienza con la blanca en la cocina. Mete tus siete bolas y luego la negra para ganar; si metes la negra antes, pierdes. También puedes mirar como espectador; en solitario juegas contra la máquina.' : pendingGame === 'domino' ? 'Dominó. En partidas de 2, si no puedes jugar robas del pozo y conservas el turno hasta poder jugar o vaciarlo; si está vacío, pasas. Con 4 jugadores no se roba: si no puedes jugar, pasas y los puestos 1 y 3 forman equipo contra 2 y 4. En un tranque, gana quien tenga menos puntos en sus fichas y recibe los puntos de las fichas rivales; si empatan, nadie suma. Capicúa añade 25 puntos. Puedes practicar contra la máquina o mirar una partida en curso.' : 'Trivia de opciones'}. ${pendingGame === 'domino' ? 'En multijugador, el primero en llegar a 200 gana. También puedes jugar solo localmente o mirar como espectador.' : `En sala compartes la ronda; en solitario juegas localmente${pendingGame === 'stop' || pendingGame === 'poker' || pendingGame === 'billiards' ? ' y tus puntos quedan en esta partida' : ', sin puntos, insignias ni Top 10'}.`}`}</p>
            ${offlineLocalSession && html`<span class="offline-entry-note" role="status">Esta sesión solo permite partidas locales. Para entrar a una sala compartida, inicia sesión con conexión.</span>`}
            <div class="dialog-actions game-entry-actions">
              ${!offlineLocalSession && html`<button type="button" class="confirm-button" title="Entrar a la partida compartida" onPointerDown=${(event) => event.stopPropagation()} onClick=${unirseAPartidaExistente}>${pendingGame === 'radio' ? 'ENTRAR A LA SALA' : 'JUGAR MULTIJUGADOR'}</button>`}
              ${pendingGame !== 'radio' && html`<button type="button" class="solo-button" onPointerDown=${(event) => event.stopPropagation()} onClick=${crearPartidaLocal}>JUGAR SOLO</button>`}

            </div>
          </section>
        </div>
      `}
      ${adminPointsOpen && isAppAdmin && html`
        <div class="modal-backdrop admin-points-backdrop" role="presentation" onClick=${(event) => { if (event.target === event.currentTarget) setAdminPointsOpen(false); }}>
          <section class="profile-dialog admin-points-dialog" role="dialog" aria-modal="true" aria-labelledby="admin-points-title" onClick=${(event) => event.stopPropagation()}>
            <button type="button" class="profile-close" aria-label="Cerrar dar puntos" onClick=${() => setAdminPointsOpen(false)}>×</button>
            <span class="profile-kicker">ADMINISTRACIÓN DE LA SALA</span>
            <h2 id="admin-points-title">Dar puntos</h2>
            <p>Elige un perfil y una cantidad. También puedes seleccionarte a ti mismo.</p>
            <form class="admin-points-form" onSubmit=${grantAdminPoints}>
              <label>DESTINATARIO
                <select value=${adminPointsTarget} onChange=${(event) => { setAdminPointsTarget(event.currentTarget.value); setAdminPointsNotice(''); }}>
                  <option value="">Elige un perfil</option>
                  ${adminPointRecipients.map((person) => html`<option value=${person.addr} key=${person.addr}>${person.name}${person.addr === session.selfAddr ? ' · tú (admin)' : ''}</option>`)}
                </select>
              </label>
              <label>CANTIDAD DE PUNTOS
                <input type="number" min="1" max="100000" step="1" value=${adminPointsAmount} onInput=${(event) => { setAdminPointsAmount(event.currentTarget.value); setAdminPointsNotice(''); }} />
              </label>
              <span class="admin-points-notice" role="status">${adminPointsNotice || 'Máximo 100.000 puntos por operación.'}</span>
              <div class="admin-points-actions">
                <button type="button" class="admin-access-secondary" onClick=${() => setAdminPointsOpen(false)}>CANCELAR</button>
                <button type="submit" class="admin-access-primary" disabled=${!adminPointsTarget || !Number.isSafeInteger(Math.floor(Number(adminPointsAmount))) || Number(adminPointsAmount) < 1 || Number(adminPointsAmount) > 100000}>DAR PUNTOS</button>
              </div>
            </form>
          </section>
        </div>
      `}
      ${storeOpen && html`
        <div class="modal-backdrop profile-backdrop" onClick=${() => setStoreOpen(false)}>
          <section class="profile-dialog store-dialog" role="dialog" aria-modal="true" aria-labelledby="store-title" onClick=${(event) => event.stopPropagation()}>
            <button type="button" class="profile-close" aria-label="Cerrar tienda" onClick=${() => setStoreOpen(false)}>×</button>
            <span class="profile-kicker">TIENDA DE LA APP</span>
            <h2 id="store-title">Puntos y objetos</h2>
            <p class="store-preview-note">Toca «VISTA PREVIA · PROBAR» en cualquier artículo para ver cómo luce antes de comprarlo. Los sonidos también se pueden escuchar desde su vista previa.</p>
            <${ShopPanel} key="standalone-store"
              addr=${session.selfAddr || localIdentity}
              canUseDjSound=${localCanUseDjSound}
              wallet=${goldPure.economy?.wallets?.[economyIdentity]}
              inventory=${goldPure.economy?.inventories?.[economyIdentity] || {}}
              equipped=${goldPure.economy?.equipped?.[economyIdentity] || {}}
              recipients=${economyRecipients}
              canManage=${true}
              canSetPrices=${isAppAdmin}
              canPreviewDonorShop=${isAppAdmin}
              onPreviewDonorShop=${() => setAdminDonorPreviewOpen(true)}
              prices=${goldPure.economy?.shopPrices || {}}
              restrictions=${shopRestrictionList(goldPure)}
              donationPrizeCatalog=${goldPure.donationPrizeCatalog || []}
              donationClaim=${null}
              donationCodeNotice=${donationCodeNotice}
              generatedDonationCode=${generatedDonationCode}
              onCopyDonationCode=${copyDonationCode}
              onSetPrice=${setShopItemPrice}
              onSetRestriction=${setShopItemRestriction}
              onSetDonationPrize=${setDonationPrizeItem}
              onCreateDonationKey=${createDonationKey}
              onRedeemDonationKey=${redeemDonationKey}
              onChooseDonationPrize=${chooseDonationPrize}
              onCloseDonationClaim=${closeDonationPrizeClaim}
              notice=${economyNotice}
              previewItemId=${liveCosmeticPreview?.id || ''}
              previewName=${nameFor(localIdentity, readEntryName(localIdentity) || session.selfName || 'TuNick')}
              previewNameStyle=${nameStyleFor(localIdentity)}
              onBuy=${buyEconomyItem}
              onEquip=${equipEconomyItem}
              onUnequip=${unequipEconomyItem}
              onGiftPoints=${giftEconomyPoints}
              onGiftObject=${giftEconomyObject}
              onGiftRoom=${giftEconomyRoom}
              onTryPreview=${previewCosmeticForThirtySeconds}
            />
          </section>
        </div>
      `}
      <${DonorPrizePortal}
        claim=${localDonationClaimAuthorized ? localDonationClaim : null}
        onChoose=${chooseDonationPrize}
        onClose=${() => {
          if (adminDonorPreviewOpen) setAdminDonorPreviewOpen(false);
          else closeDonationPrizeClaim();
        }}
        adminPreview=${adminDonorPreviewOpen && isAppAdmin}
        previewItems=${(goldPure.donationPrizeCatalog || []).length ? goldPure.donationPrizeCatalog : PREMIOS_DONANTES.map((item) => item.id)}
        previewOnly=${!(goldPure.donationPrizeCatalog || []).length}
        onAdminChoose=${(itemId) => {
          if (!isAppAdmin || !session.selfAddr) return;
          try {
            session.send({ type: 'adminDonationSelfChoose', itemId });
            setDonationCodeNotice('Premio aplicado al perfil de administrador.');
            setAdminDonorPreviewOpen(false);
          } catch {
            setDonationCodeNotice('No se pudo aplicar el premio. Inténtalo de nuevo.');
          }
        }}
      />
      ${roomGiftPresentation && html`
        <div class="room-gift-backdrop" role="presentation" onClick=${() => setRoomGiftPresentation(null)}>
          <section class="room-gift-dialog" role="dialog" aria-modal="true" aria-labelledby="room-gift-title" onClick=${(event) => event.stopPropagation()}>
            <${RoomGiftArtwork} itemId=${roomGiftPresentation.itemId} emoji=${roomGiftPresentation.emoji || '🎁'} />
            <h2 id="room-gift-title">¡${roomGiftPresentation.name || 'Regalo para la sala'}!</h2>
            <p><strong>${roomGiftPresentation.fromName || 'Un jugador'}</strong> envió un regalo para todos.</p>
            <button type="button" class="room-gift-close" onClick=${() => { sendGiftThanks(roomGiftPresentation); setRoomGiftPresentation(null); }}>¡Gracias! 🤗</button>
          </section>
        </div>
      `}
      ${economyNoticeToast && html`
        <aside class="economy-notice-toast" role="status" aria-live="polite">
          <span class="economy-toast-icon" aria-hidden="true">${economyNoticeToast.noticeType === 'thanks' ? '🤗' : economyNoticeToast.kind === 'points' ? '🪙' : (economyNoticeToast.emoji || '🎁')}</span>
          <span class="economy-toast-copy">
            ${economyNoticeToast.noticeType === 'thanks'
              ? html`<strong>${economyNoticeToast.name || 'Un jugador'} te agradece 🤗</strong>`
              : html`<strong>${economyNoticeToast.fromName || 'Un jugador'} te envió ${economyNoticeToast.kind === 'points' ? `${economyNoticeToast.amount} puntos` : (economyNoticeToast.itemName || 'un regalo')}.</strong>`}
            ${economyNoticeToast.sendError && html`<small>${economyNoticeToast.sendError}</small>`}
          </span>
          ${economyNoticeToast.noticeType === 'gift' && html`<button type="button" onClick=${() => sendGiftThanks(economyNoticeToast)}>Gracias 🤗</button>`}
          <button type="button" class="economy-toast-close" aria-label="Cerrar aviso" onClick=${() => setEconomyNoticeToast(null)}>×</button>
        </aside>
      `}
      ${!profilePlayer && profileNotice === 'Guardado, entrando...' && html`<div class="profile-save-toast" role="status">Guardado, entrando...</div>`}
      ${profilePlayer && html`
        <div class="modal-backdrop profile-backdrop" onClick=${closeProfile}>
          <section class=${`profile-dialog ${profileLightTheme ? 'profile-theme-light' : 'profile-theme-dark'} ${profileEquipped.background || ''} ${isSharedAppAdministrator(goldPure, profilePlayer.addr) ? 'profile-admin-frame' : ''} ${profileIsSelf || isAppAdmin ? '' : 'profile-readonly-view'}`} role="dialog" aria-modal="true" aria-labelledby="profile-title" onClick=${(event) => event.stopPropagation()}>
            <button type="button" class="profile-close" aria-label="Cerrar perfil" onClick=${closeProfile}>×</button>
            <button type="button" class="profile-theme-toggle" aria-label=${profileLightTheme ? 'Cambiar a tema oscuro solo para el perfil' : 'Cambiar a tema claro solo para el perfil'} title=${profileLightTheme ? 'Tema claro del perfil · cambiar a oscuro' : 'Tema oscuro del perfil · cambiar a claro'} aria-pressed=${profileLightTheme} onClick=${() => setProfileLightTheme((current) => !current)}>${profileLightTheme ? '☀' : '☾'}</button>
            ${profileIsSelf && html`<button type="button" class="profile-audio-toggle" aria-label=${holidayMusicOn ? 'Apagar jingle de la sala de espera' : 'Encender jingle de la sala de espera'} title=${holidayMusicOn ? 'Apagar jingle' : 'Encender jingle'} aria-pressed=${holidayMusicOn} onClick=${toggleHolidayMusic}>${holidayMusicOn ? '♫' : '♪'}</button>`}
            <h2 id="profile-title" class=${`profile-title-frame ${isSharedAppAdministrator(goldPure, profilePlayer.addr) ? '' : (profileEquipped.frame || '')} ${profileTitleColorLocked ? 'profile-title-color-locked' : ''}`} style=${{ ...profileTitleStyle, '--profile-picked-color': profileTitleColor, '--profile-color': profileTitleColor || 'var(--color-shop-accent)' }}><span class="profile-avatar-mark" aria-hidden="true">${avatarFor(profilePlayer.addr, profilePlayer.name)}</span>${profileEmojiItem && html`<span class=${`profile-cosmetic-emoji profile-cosmetic-emoji-${profileEmojiItem.emojiEffect || 'glow'}`} aria-hidden="true">${profileEmojiItem.emoji}</span>`}${nameFor(profilePlayer.addr, profilePlayer.name)}</h2>
            ${profileIsSelf && html`<details class="profile-avatar-picker" aria-label="Elegir avatar compartido">
              <summary class="profile-avatar-picker-summary"><span class="profile-avatar-picker-label">AVATAR COMPARTIDO</span><span class="profile-avatar-picker-current" aria-hidden="true">${avatarFor(profilePlayer.addr, profilePlayer.name)}</span><span class="profile-avatar-picker-chevron" aria-hidden="true">⌄</span></summary>
              <div class="profile-avatar-options" role="group" aria-label="Elegir emoji o inicial para el avatar">
                ${PROFILE_AVATARS.map((avatar) => html`<button type="button" class=${`profile-avatar-option ${currentProfileAvatar === avatar ? 'is-selected' : ''}`} aria-pressed=${currentProfileAvatar === avatar} aria-label=${avatar === 'initial' ? 'Usar la inicial de tu nombre' : `Usar avatar ${avatar}`} title=${avatar === 'initial' ? 'Usar inicial' : `Usar ${avatar}`} onClick=${() => chooseProfileAvatar(avatar)} key=${avatar}><span>${avatar === 'initial' ? avatarFor(profilePlayer.addr, profilePlayer.name) : avatar}</span>${avatar === 'initial' && html`<small>INICIAL</small>`}</button>`)}
              </div>
              <small class="profile-avatar-picker-note">El avatar elegido sustituye la inicial en tu perfil y se comparte con las demás personas de la sala.</small>
            </details>`}
            
            ${profileEquipped.sound && (!SHOP_ITEMS.find((item) => item.id === profileEquipped.sound)?.djOnly || (profileIsSelf && profileCanUseDjSound)) && html`<button type="button" class="profile-sound-test" onClick=${() => playCosmeticSound(profileEquipped.sound)}>▶ PROBAR SONIDO EQUIPADO</button>`}
            ${profileEquipped.badge === 'insignia-corona' ? html`<span class="profile-cosmetic-badge">👑 VIP</span>` : profileEquipped.badge === 'insignia-fuego' ? html`<span class="profile-cosmetic-badge profile-cosmetic-badge-fire">🔥 EN FUEGO</span>` : null}
            <div class="profile-likes">
              ${profileIsSelf ? html`
                <span class="profile-like-count" aria-label=${`${profileLikeCount} me gusta`}><span aria-hidden="true">👍</span> ${profileLikeCount}</span>
              ` : html`
                <button type="button" class="profile-like-button" onClick=${likeProfile} disabled=${profileLikedBySelf || pendingProfileLike === profilePlayer.addr} aria-label=${profileLikedBySelf ? `Ya diste me gusta; ${profileLikeCount} en total` : `${profileLikeCount} me gusta; dar me gusta`}>
                  <span aria-hidden="true">👍</span> ${profileLikeCount}
                </button>
              `}
              <span class="profile-like-notice" role="status">${profileLikeNotice}</span>
            </div>
            ${profileIsSelf && isAppAdmin && html`
              <details class="profile-admin-backup" aria-label="Respaldo de perfiles, puntos y artículos">
                <summary class="profile-admin-backup-summary"><strong>RESPALDO PARA ACTUALIZAR EL XDC</strong><span>Exportar o importar perfiles, puntos y artículos</span></summary>
                <p>El respaldo conserva los perfiles de usuarios y admin, sus verificadores de clave, apodos, avatares, colores, «Me gusta», monedas, artículos y efectos equipados, premios de donación, usos consumibles, progreso y nivel de insignias, y puntuaciones de los juegos en las salas. También conserva los datos de administración cifrados y las preferencias y registros persistentes de Radio. En el XDC nuevo, entra como admin e importa el archivo para fusionar estos datos con los existentes sin duplicar registros. El archivo contiene datos sensibles: guárdalo en un lugar seguro y no lo compartas públicamente.</p>
                <div class="profile-admin-backup-actions">
                  <button type="button" onClick=${exportProfileDataBackup}>PREPARAR DESCARGA</button>
                  <button type="button" onClick=${copyProfileBackupText}>COPIAR RESPALDO</button>
                  <label class="profile-admin-backup-file-label">${profileBackupImporting ? 'IMPORTANDO…' : 'IMPORTAR RESPALDO'}
                    <input type="file" accept="application/json,.json" aria-label="Seleccionar archivo de respaldo de la app" disabled=${profileBackupImporting} onChange=${importProfileDataBackup} />
                  </label>
                </div>
                ${profileBackupDownload && html`<a class="profile-admin-backup-download" href=${profileBackupDownload.url} download=${profileBackupDownload.fileName}>DESCARGAR ARCHIVO JSON</a>`}
                ${profileBackupText && html`<label class="profile-admin-backup-json-label" for="profile-admin-backup-json">RESPALDO JSON · selecciona y copia</label><textarea id="profile-admin-backup-json" class="profile-admin-backup-json" readonly rows="7" value=${profileBackupText} onFocus=${(event) => event.currentTarget.select()} aria-label="Texto JSON del respaldo"></textarea>`}
                <span class="profile-admin-backup-status" role="status">${profileBackupNotice || 'Copia el respaldo y guárdalo en un lugar seguro. Para restaurarlo, importa el archivo .json desde una sesión admin verificada; los puntos e inventarios se fusionan sin duplicarlos.'}</span>
              </details>
              <details class="profile-admin-donations" aria-label="Avisos de donaciones por PayPal">
                <summary>AVISO DE DONACIÓN (${profilePaypalDonationNotices.length})</summary>
                <p>Estos avisos los envían los usuarios; la app no puede comprobar los pagos de PayPal.</p>
                ${profilePaypalDonationNotices.length ? profilePaypalDonationNotices.map((notice) => html`
                  <article class="profile-admin-donation" key=${notice.id}>
                    <span><b>${nameFor(notice.addr, notice.name)}</b> avisó que hizo una donación por PayPal.</span>
                    <button type="button" onClick=${() => setProfilePlayer({ addr: notice.addr, name: nameFor(notice.addr, notice.name) })}>VER PERFIL</button>
                  </article>
                `) : html`<p>Aún no hay avisos de donación.</p>`}
              </details>
            `}
            ${isAppAdmin && !profileIsSelf && profileHasReportedPaypalDonation && html`
              <section class="profile-admin-message" aria-label="Premio por donación de PayPal">
                <strong class="profile-kicker">PREMIOS POR DONACIÓN · SISTEMA INDEPENDIENTE</strong>
                <button type="button" class="profile-admin-message-toggle"
                  disabled=${profileHasDonationReward || !(goldPure.donationPrizeCatalog || []).length}
                  onClick=${() => createDonationKey(goldPure.donationPrizeCatalog || [], profilePlayer.addr)}>
                  ${profileHasDonationReward ? 'PREMIO YA OTORGADO' : 'GENERAR CÓDIGO DE UN SOLO USO'}
                </button>
                ${generatedDonationCode && html`<div class="donation-code-copy-row"><code>${generatedDonationCode}</code><button type="button" class="donation-code-copy-button" onClick=${() => copyDonationCode(generatedDonationCode)}>COPIAR CLAVE</button></div>`}
                <span class="profile-color-note" role="status">${profileNotice || (!(goldPure.donationPrizeCatalog || []).length ? 'Activa primero los premios disponibles en Administrar tienda y premios.' : 'Clave vinculada al perfil; elige un premio de donación una sola vez.')}</span>
              </section>
            `}

            ${isAppAdmin && !profileIsSelf && html`
              <section class="profile-admin-message">
                <button type="button" class="profile-admin-message-toggle" aria-expanded=${adminProfileMessageOpen} onClick=${() => { setAdminProfileMessageOpen((open) => !open); setAdminProfileMessageNotice(''); }}>
                  ✉ ENVIAR MENSAJE AL USUARIO
                </button>
                ${adminProfileMessageOpen && html`
                  <form class="profile-admin-message-form" onSubmit=${sendAdminProfileMessage}>
                    <span class="profile-admin-message-help">Como admin, puedes enviar un mensaje o un código de canje a este perfil. Escribe @ para buscar y seleccionar otro admin o usuario.</span>
                    <span class="profile-admin-message-recipient" role="status">PARA · @${adminMessageRecipient?.name || nameFor(profilePlayer.addr, profilePlayer.name || 'Usuario')}</span>
                    <label class="profile-admin-message-compose-label">MENSAJE
                      <textarea maxlength="240" rows="3" value=${adminProfileMessageDraft} placeholder="Escribe @ para buscar admin o usuario…" aria-label="Mensaje de la administradora; escribe arroba para elegir un perfil" onInput=${(event) => { setAdminProfileMessageDraft(event.currentTarget.value); setAdminProfileMessageNotice(''); }}></textarea>
                    </label>
                    ${adminMessageMentionMatch && html`<div class="profile-admin-mention-list" role="listbox" aria-label="Perfiles para mencionar">
                      ${adminMessageMentionSuggestions.length ? adminMessageMentionSuggestions.map((person) => html`
                        <button type="button" class="profile-admin-mention-option" role="option" onMouseDown=${(event) => event.preventDefault()} onClick=${() => {
                          const value = String(adminProfileMessageDraft || '');
                          const match = value.match(/(?:^|\s)@([^\s@]*)$/);
                          const prefix = match ? value.slice(0, value.length - match[0].length) : value;
                          setAdminProfileMessageTarget(person.addr);
                          setAdminProfileMessageDraft(`${prefix}${prefix && !/\s$/.test(prefix) ? ' ' : ''}@${person.name} `);
                          setAdminProfileMessageNotice('');
                        }} key=${person.addr}><strong>@${person.name}</strong><small>${isSharedAppAdministrator(goldPure, person.addr) ? 'ADMIN' : 'USUARIO'}</small></button>
                      `) : html`<span class="profile-admin-mention-empty">No hay perfiles que coincidan.</span>`}
                    </div>`}
                    <button type="submit" disabled=${!adminProfileMessageDraft.trim() || !adminMessageRecipient || adminMessageRecipient.addr === session.selfAddr}>ENVIAR MENSAJE</button>
                    <span role="status">${adminProfileMessageNotice || 'Elige el destinatario escribiendo @ y seleccionando un perfil.'}</span>
                  </form>
                `}
              </section>
            `}
            ${profileIsSelf && html`
              <section class="profile-radio-id" aria-label="Identificador personal de Un Chin de Radio">
                <button type="button" class="profile-radio-id-toggle" aria-expanded=${profileRadioIdOpen} onClick=${() => { setProfileRadioIdOpen((open) => !open); setProfileRadioIdNotice(''); }}>
                  <span>ID DE INVITACIÓN DE LA APP</span><span aria-hidden="true">${profileRadioIdOpen ? '−' : '+'}</span>
                </button>
                ${profileRadioIdOpen && html`
                  <div class="profile-radio-id-content">
                    <code>${radioUserId(profilePlayer.addr)}</code>
                    <span class="profile-color-note">Comparte este ID durante el registro general de la app. La persona nueva recibe 100 puntos y tú recibes 150 puntos por cada nuevo usuario que se registre con tu ID.</span>
                    <button type="button" class="profile-radio-id-copy" onClick=${async () => {
                      const value = radioUserId(profilePlayer.addr);
                      try {
                        if (navigator.clipboard?.writeText) {
                          await navigator.clipboard.writeText(value);
                          setProfileRadioIdNotice('ID copiado.');
                          return;
                        }
                      } catch { /* Try the selection-based fallback for embedded browsers. */ }
                      let copied = false;
                      const fallback = document.createElement('textarea');
                      fallback.value = value;
                      fallback.setAttribute('readonly', '');
                      fallback.style.position = 'fixed';
                      fallback.style.left = '-9999px';
                      fallback.style.top = '0';
                      document.body.appendChild(fallback);
                      fallback.focus();
                      fallback.select();
                      try { copied = document.execCommand('copy'); } catch { copied = false; }
                      fallback.remove();
                      setProfileRadioIdNotice(copied ? 'ID copiado.' : 'Mantén pulsado el ID para copiarlo.');
                    }}>COPIAR ID</button>
                    <span role="status">${profileRadioIdNotice}</span>
                  </div>
                `}
              </section>
            `}

            ${profileIsSelf && html`
              ${isAppAdmin && html`<form class="profile-name-form" onSubmit=${(event) => {
                event.preventDefault();
                const name = profileNameDraft.trim().replace(/\s+/g, ' ');
                const key = normalizeProfileName(name);
                if (name.length < 2 || name.length > 24) { setProfileNotice('El nombre debe tener entre 2 y 24 caracteres.'); return; }
                const isOfficialAdminNickname = normalizeProfileName(name) === normalizeProfileName(OFFICIAL_ADMIN_NICK)
                  && isSharedAppAdministrator(goldPure, session.selfAddr);
                if (/^jugador \d+$/.test(key) && !isOfficialAdminNickname) { setProfileNotice('Elige otro nombre; ese formato se usa para identificar jugadores sin nombre.'); return; }
                if (profileNameTaken && !isOfficialAdminNickname) { setProfileNotice('Nombre no disponible. Agrega una letra o un número para diferenciarlo.'); return; }
                rememberEntryName(name);
                try {
                  window.localStorage.setItem(LOCAL_ENTRY_NAME_KEY, name);
                  window.localStorage.setItem(PLAYER_NAME_STORAGE_KEY, name);
                  if (session.selfAddr) window.localStorage.setItem(profileNameStorageKey(session.selfAddr), name);
                } catch { /* El perfil sigue disponible durante esta sesión. */ }
                if (!window.webxdc || !window.webxdc.selfAddr) {
                  setEntryNameDraft(name);
                  setHasEntered(true);
                  setProfileNotice('Guardado, entrando...');
                  setProfilePlayer(null);
                  return;
                }
                const requestId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
                setPendingProfileName(requestId);
                setProfileNotice('Guardando nombre…');
                let sendAttempts = 0;
                const sendName = () => {
                  sendAttempts += 1;
                  try {
                    session.send({ type: 'profileName', name, requestId });
                  } catch {
                    if (sendAttempts < 6) {
                      window.setTimeout(sendName, Math.max(1_200, Number(window.webxdc?.sendUpdateInterval) || 1_000));
                      setProfileNotice('La sala está ocupada; reintentando guardar el nombre…');
                    } else {
                      setPendingProfileName((current) => current === requestId ? '' : current);
                      setProfileNotice('No se pudo enviar el nombre por el límite temporal de la sala. Espera un momento e inténtalo de nuevo.');
                    }
                  }
                };
                sendName();
              }}>
                <label class="profile-label" for="profile-name-input">NOMBRE ÚNICO</label>
                <div class="profile-name-row">
                  <input id="profile-name-input" ref=${profileNameInputRef} type="text" maxlength="24" autocomplete="nickname" placeholder="Añadir apodo" value=${profileNameDraft} onPointerDown=${(event) => { event.stopPropagation(); event.currentTarget.focus(); }} onClick=${(event) => event.currentTarget.focus()} onInput=${(event) => { setProfileNameDraft(event.currentTarget.value); setProfileNotice(''); }} />
                  <button type="submit" disabled=${!profileNameDraft.trim() || (profileNameTaken && !(isAppAdmin && normalizeProfileName(profileNameDraft) === normalizeProfileName(OFFICIAL_ADMIN_NICK))) || !!pendingProfileName}>Guardar</button>
                </div>
                <span class="profile-color-note" role="status">${profileNotice || (profileNameTaken ? 'Nombre no disponible. Prueba agregando una letra o un número.' : 'Los nombres no distinguen entre mayúsculas ni tildes.')}</span>
                ${(profileNameTaken || profileNotice.includes('no disponible') || profileNotice.includes('no respondió')) && html`<button type="button" class="profile-name-suggestion" onClick=${suggestProfileName}>AÑADIR UN NÚMERO DISPONIBLE</button>`}
              </form>`}

            `}
            ${profileIsSelf && isAppAdmin && html`
              <details class="profile-admin-nickname">
                <summary>CAMBIAR MI NICK DE ADMIN</summary>
                <p>Esto cambia el nick visible en la sala. La identidad segura de la cuenta sigue siendo P@nd@S; puedes restaurar ese nick cuando quieras.</p>
                <form onSubmit=${async (event) => {
                  event.preventDefault();
                  if (!session.selfAddr || !isAppAdmin) return;
                  const name = String(profileNameDraft || '').trim().replace(/\s+/g, ' ').slice(0, 24);
                  if (name.length < 2) {
                    setProfileNotice('El nick debe tener al menos 2 caracteres.');
                    return;
                  }
                  const isOfficialAdminNickname = normalizeProfileName(name) === normalizeProfileName(OFFICIAL_ADMIN_NICK);
                  const isOfficialAdminProfile = goldPure.profileByAddr?.[session.selfAddr] === accountIdFromName(OFFICIAL_ADMIN_NICK);
                  const ownProfileNameKey = goldPure.profileByAddr?.[session.selfAddr] || session.selfAddr;
                  const taken = !isOfficialAdminProfile && Object.entries(game.profileNames || {}).some(([addr, profile]) => (
                    addr !== session.selfAddr && addr !== ownProfileNameKey && normalizeProfileName(profile?.name) === normalizeProfileName(name)
                  ));
                  if (isOfficialAdminNickname) {
                    if (!isOfficialAdminProfile || !isSharedAppAdministrator(goldPure, session.selfAddr)) {
                      setProfileNotice('Solo el perfil P@nd@S verificado puede recuperar este nick.');
                      return;
                    }
                    const secret = String(adminNickSecretDraft || '');
                    const failedAttempts = goldPure.adminLoginAttempts?.[session.selfAddr] || {};
                    const lockedUntil = Number(failedAttempts.lockedUntil) || 0;
                    if (lockedUntil > Date.now()) {
                      setProfileNotice(`Acceso bloqueado. Vuelve a intentarlo en ${formatTime(lockedUntil - Date.now())}.`);
                      return;
                    }
                    try {
                      if (!validAdminSecret(secret) || !goldPure.adminCredential) throw new Error('Credencial no disponible');
                      const privateKey = await unlockAdminCredential(goldPure.adminCredential, secret);
                      const nonce = bytesToBase64(randomBytes(24));
                      const signature = await signAdminAuth(privateKey, 'adminAccessAttempt', session.selfAddr, nonce);
                      ADMIN_UNLOCKED_KEYS.set(session.selfAddr, privateKey);
                      session.send({ type: 'adminAccessAttempt', nonce, signature });
                      setAdminNickSecretDraft('');
                      setProfileNotice('Clave secreta verificada. Guardando el nick P@nd@S…');
                    } catch {
                      try { session.send({ type: 'adminLoginFailed' }); } catch { /* Keep the verification error visible. */ }
                      const failures = Math.min(ADMIN_MAX_ATTEMPTS, (Number(failedAttempts.failures) || 0) + 1);
                      setAdminNickSecretDraft('');
                      setProfileNotice(failures >= ADMIN_MAX_ATTEMPTS
                        ? 'Clave secreta incorrecta. Acceso bloqueado durante 10 minutos.'
                        : `No se pudo verificar la clave secreta. Intento ${failures} de ${ADMIN_MAX_ATTEMPTS}.`);
                      return;
                    }
                  } else if (taken) {
                    setProfileNotice('Ese nick ya está en uso. Elige otro.');
                    return;
                  }
                  const requestId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
                  setPendingProfileName(requestId);
                  setProfileNotice('Guardando nick…');
                  try {
                    session.send({ type: 'profileName', name, requestId });
                  } catch {
                    setPendingProfileName('');
                    setProfileNotice('No se pudo guardar el nick. Espera un momento e inténtalo de nuevo.');
                  }
                }}>
                  <label class="profile-label" for="admin-display-nick">NICK VISIBLE</label>
                  <div class="profile-name-row">
                    <input id="admin-display-nick" type="text" maxlength="24" autocomplete="nickname" value=${profileNameDraft} onInput=${(event) => { setProfileNameDraft(event.currentTarget.value); setProfileNotice(''); }} />
                    <button type="submit" disabled=${profileNameDraft.trim().length < 2 || !!pendingProfileName || (normalizeProfileName(profileNameDraft) === normalizeProfileName(OFFICIAL_ADMIN_NICK) && adminNickSecretDraft.length < ADMIN_SECRET_MIN_LENGTH)}>${normalizeProfileName(profileNameDraft) === normalizeProfileName(OFFICIAL_ADMIN_NICK) ? 'VERIFICAR Y GUARDAR P@nd@S' : 'GUARDAR NICK'}</button>
                  </div>
                  <button type="button" class="profile-name-suggestion" aria-expanded=${adminNickSecretOpen} onClick=${() => { const next = !adminNickSecretOpen; setAdminNickSecretOpen(next); if (!next) setAdminNickSecretDraft(''); setProfileNotice(''); }}>${adminNickSecretOpen ? 'OCULTAR CLAVE SECRETA' : 'VERIFICAR CLAVE SECRETA PARA USAR P@nd@S'}</button>
                  ${adminNickSecretOpen && html`<label class="profile-admin-secret-label" for="admin-nick-secret">CLAVE SECRETA DE ADMIN
                    <input id="admin-nick-secret" type="password" minlength=${ADMIN_SECRET_MIN_LENGTH} maxlength=${ADMIN_SECRET_MAX_LENGTH} autocomplete="current-password" value=${adminNickSecretDraft} onInput=${(event) => { setAdminNickSecretDraft(event.currentTarget.value); setProfileNotice(''); }} />
                  </label>`}
                  <span class="profile-color-note" role="status">${profileNotice || 'Verifica la clave secreta para restaurar el nick oficial P@nd@S.'}</span>
                </form>
              </details>
            `}
            <div class="profile-color-preview">
              <span class=${`profile-avatar ${profileEquipped.frame || ''}`} style=${{ '--profile-color': currentProfileColor || 'var(--color-trivia-line)' }}></span>
              <span class="profile-color-caption">${selectedProfileColor ? selectedProfileColor.label : 'Sin color elegido'}</span>
            </div>
            ${profileIsSelf ? html`
            ${profileIsSelf && html`
              <section class="profile-color-picker" aria-label="Elegir color del perfil">
                <button type="button" class="profile-color-toggle" aria-expanded=${profileColorsOpen} aria-controls="profile-color-options" onClick=${() => setProfileColorsOpen((open) => !open)}>
                  <span>COLOR DE PERFIL</span>
                  <span class="profile-color-current">${selectedProfileColor ? selectedProfileColor.label : 'Elegir color'}</span>
                  <span class=${`profile-color-chevron ${profileColorsOpen ? 'is-open' : ''}`} aria-hidden="true">⌄</span>
                </button>
                <div class="profile-color-options" id="profile-color-options" hidden=${!profileColorsOpen}>
                  ${PROFILE_COLORS.map((color) => html`
                    <button
                      type="button"
                      class="profile-color-option"
                      style=${{ '--swatch-color': color.value }}
                      aria-label=${`Elegir color ${color.label}`}
                      aria-pressed=${currentProfileColor === color.value}
                      onClick=${() => chooseProfileColor(color.value)}
                    >
                      <span class="profile-color-swatch" aria-hidden="true"></span>
                      <span>${color.label}</span>
                    </button>
                  `)}
                </div>
              </section>
              ${isAppAdmin && html`<details class="profile-security-panel profile-credential-panel">
                <summary>CAMBIAR CLAVE DE ENTRADA DE P@nd@S</summary>
                <p class="profile-color-note">Esta es la clave de 8 caracteres que usas para entrar al perfil; no es la clave secreta de admin.</p>
                <form class="profile-credential-form" onSubmit=${changeProfileCredential}>
                  <label class="profile-label">CLAVE ACTUAL
                    <input type="password" maxlength="8" autocomplete="current-password" value=${profileCredentialCurrentDraft} onInput=${(event) => { setProfileCredentialCurrentDraft(event.currentTarget.value.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 8)); setProfileCredentialNotice(''); }} />
                  </label>
                  <label class="profile-label">NUEVA CLAVE
                    <input type="password" maxlength="8" autocomplete="new-password" value=${profileCredentialDraft} onInput=${(event) => { setProfileCredentialDraft(event.currentTarget.value.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 8)); setProfileCredentialNotice(''); }} />
                  </label>
                  <label class="profile-label">REPETIR NUEVA CLAVE
                    <input type="password" maxlength="8" autocomplete="new-password" value=${profileCredentialConfirmDraft} onInput=${(event) => { setProfileCredentialConfirmDraft(event.currentTarget.value.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 8)); setProfileCredentialNotice(''); }} />
                  </label>
                  <button type="submit" class="profile-pv-form-button" disabled=${!claveValida(profileCredentialCurrentDraft) || !claveValida(profileCredentialDraft) || profileCredentialDraft !== profileCredentialConfirmDraft}>CAMBIAR CLAVE</button>
                  <span class="profile-color-note" role="status">${profileCredentialNotice || 'La sala comprobará la clave actual antes de guardar la nueva.'}</span>
                </form>
              </details>`}
              <details class="profile-donation-notice">
                <summary>AVISO DE DONACIÓN · OPCIONAL</summary>
                <div class="profile-donation-notice-copy">
                  <p>Como agradecimiento por tu apoyo, la administradora te envía este fuerte abrazo 🤗 y un código personal para visitar la tienda para donantes. Si quieres, avisa aquí a la administradora. El aviso es opcional, pero es necesario para poder entregarte tu premio.</p>
                  <button type="button" class="cafe-donation-report" disabled=${isAppAdmin || hasReportedPaypalDonation || paypalDonationNoticeText === 'Enviando aviso…' || paypalDonationNoticeText.startsWith('Aviso enviado')} onClick=${reportPaypalDonation}>${isAppAdmin ? 'OPCIÓN PARA USUARIOS' : hasReportedPaypalDonation || paypalDonationNoticeText.startsWith('Aviso enviado') ? 'AVISO ENVIADO' : 'AVISAR'}</button>
                  <span role="status">${paypalDonationNoticeText || (hasReportedPaypalDonation ? 'Ya enviaste un aviso. No se necesita repetirlo.' : '')}</span>
                </div>
              </details>
            `}
            ` : null}
            ${profilePlayer && (profileIsSelf || profileAdminMessages.length > 0) && html`
              <details class=${`profile-pv-panel ${unreadAdminMessageIds.length ? 'profile-pv-unread' : ''}`}>
                <summary onClick=${() => markProfileMessagesRead(unreadAdminMessageIds)}>${profileIsSelf && isAppAdmin ? 'MENSAJES RECIBIDOS / PARA EL ADMIN' : 'MENSAJES RECIBIDOS DEL ADMIN'} · ${profileAdminMessages.length}${unreadAdminMessageIds.length ? ` · ${unreadAdminMessageIds.length} SIN LEER` : ''}</summary>
                <div class="profile-pv-list">
                  ${profileAdminMessages.length ? profileAdminMessages.map((message) => html`
                    <article class="profile-pv-message" key=${message.id}>
                      <div><b style=${nameStyleFor(message.from)}>${message.name || 'Administradora'}</b><time>${message.at ? new Date(message.at).toLocaleString() : ''}</time></div>
                      <p>${message.text}</p>
                      <button type="button" class="profile-pv-delete" aria-label="Borrar este mensaje" onClick=${() => deleteProfileMessage(message.id)}>BORRAR</button>
                    </article>
                  `) : html`<span class="profile-pv-empty">Todavía no hay mensajes de la administradora.</span>`}
                </div>
                ${profileAdminMessageCopyNotice && html`<span class="profile-pv-note" role="status">${profileAdminMessageCopyNotice}</span>`}
                <small class="profile-pv-note">Los mensajes se dirigen a este perfil. El registro de WebXDC es compartido con la sala.</small>
              </details>
            `}
            ${profilePlayer && (profileIsSelf || profilePrivateMessages.length > 0) && html`
              <details class=${`profile-pv-panel ${unreadPrivateMessageIds.length ? 'profile-pv-unread' : ''}`}>
                <summary onClick=${() => markProfileMessagesRead(unreadPrivateMessageIds)}>${profileIsSelf && isAppAdmin ? 'MENSAJES RECIBIDOS / PARA EL ADMIN' : 'MENSAJES DIRECTOS DE USUARIOS'} · ${visibleProfilePrivateMessages.length}${unreadPrivateMessageIds.length ? ` · ${unreadPrivateMessageIds.length} SIN LEER` : ''}</summary>
                <div class="profile-pv-list">
                  ${visibleProfilePrivateMessages.length ? visibleProfilePrivateMessages.map((message) => html`
                    <article class="profile-pv-message" key=${message.id}>
                      <div><b style=${nameStyleFor(message.from)}>${message.from === localIdentity ? 'Tú' : nameFor(message.from, message.fromName)}</b><time>${message.at ? new Date(message.at).toLocaleString() : ''}</time></div>
                      <p>${message.text}</p>
                      <button type="button" class="profile-pv-delete" aria-label="Borrar este mensaje" onClick=${() => deleteProfileMessage(message.id)}>BORRAR</button>
                      ${profileIsSelf && isAppAdmin && message.from !== localIdentity && html`<button type="button" class="profile-pv-action" onClick=${() => setProfilePlayer({ addr: message.from, name: nameFor(message.from, message.fromName || 'Jugador') })}>ABRIR PERFIL PARA RESPONDER</button>`}
                      ${profileIsSelf && !isAppAdmin && message.from !== localIdentity
                        && !isSharedAppAdministrator(goldPure, message.from || '')
                        && !profilePvBlocks.includes(message.from)
                        && html`<button type="button" class="profile-pv-action" onClick=${() => toggleProfilePvBlock(message.from, true)}>BLOQUEAR USUARIO</button>`}
                    </article>
                  `) : html`<span class="profile-pv-empty">${profileIsSelf ? 'Todavía no has recibido mensajes de otros usuarios.' : 'Todavía no hay mensajes en esta conversación.'}</span>`}
                </div>
                ${profileIsSelf && !isAppAdmin && html`
                  <form class="profile-pv-form" onSubmit=${sendAdminDirectMessage}>
                    <label class="profile-admin-message-compose-label">MENSAJE DIRECTO A @ADMIN
                      <textarea maxlength="520" rows="3" value=${profilePvDraft} placeholder="@admin Escribe tu mensaje…" aria-label="Mensaje directo para el administrador; empieza con arroba admin" onInput=${(event) => { setProfilePvDraft(event.currentTarget.value); setProfilePvNotice(''); }}></textarea>
                    </label>
                    <button type="submit" disabled=${!profilePvDraft.trim() || !(goldPure.primaryAdmin || (goldPure.sharedAdmins || []).length)}>ENVIAR AL ADMIN</button>
                    <span role="status">${profilePvNotice || (goldPure.primaryAdmin || (goldPure.sharedAdmins || []).length ? 'Escribe @admin seguido de tu mensaje.' : 'No hay un administrador principal disponible todavía.')}</span>
                    <small class="profile-pv-note">El mensaje llegará a la bandeja «Mensajes para / recibidos de usuarios» del admin.</small>
                  </form>
                `}
                ${profileIsSelf && profilePvBlocks.length > 0 && html`
                  <div class="profile-pv-blocked-list">
                    <strong>USUARIOS BLOQUEADOS</strong>
                    ${profilePvBlocks.map((blockedAddr) => html`
                      <div key=${blockedAddr}><span>${nameFor(blockedAddr, 'Usuario')}</span><button type="button" class="profile-pv-action" onClick=${() => toggleProfilePvBlock(blockedAddr, false)}>PERMITIR</button></div>
                    `)}
                  </div>
                `}
                ${!profileIsSelf && !isAppAdmin && html`
                  <form class="profile-pv-form" onSubmit=${sendProfilePrivateMessage}>
                    <textarea maxlength="500" rows="3" value=${profilePvDraft} placeholder=${`Escribe a ${nameFor(profilePlayer.addr, profilePlayer.name)}…`} aria-label="Mensaje para otro usuario" disabled=${profilePrivateTargetBlocked} onInput=${(event) => { setProfilePvDraft(event.currentTarget.value); setProfilePvNotice(''); }}></textarea>
                    <button type="submit" disabled=${!profilePvDraft.trim() || profilePrivateTargetBlocked}>ENVIAR MENSAJE</button>
                    <span role="status">${profilePvNotice || (profilePrivateTargetBlocked ? 'Este usuario no recibe mensajes de otros usuarios.' : 'Puedes bloquear los mensajes de otros usuarios desde tu perfil. Los mensajes del admin no se pueden bloquear.')}</span>
                    <small class="profile-pv-note">Aviso: WebXDC usa un registro compartido con la sala; estos mensajes se dirigen al perfil, pero no son privados ni están cifrados.</small>
                  </form>
                `}
              </details>
            `}
            <details class="profile-pv-panel profile-pv-safety">
              <summary>AVISO DE SEGURIDAD</summary>
              <p class="profile-pv-note">No compartas datos personales ni información importante, ni mantengas conversaciones íntimas por este medio.</p>
            </details>
            ${profileIsSelf && html`<section class="profile-points-summary" aria-label="Puntos disponibles en la tienda">
              <span>MONEDAS DISPONIBLES</span>
              <strong>${Math.max(0, Number(profileWallet?.balance) || 0)} puntos</strong>
            </section>`}
            <${OwnedItemsPanel}
              addr=${profilePlayer.addr}
              inventory=${profileInventory}
              equipped=${profileEquipped}
              giftEvents=${economyGiftEvents}
              canManage=${profileIsSelf}
              radioAccessories=${goldPure.radio?.djAccessories || []}
              radioAccessoryOwnerId=${profileAccountId}
              onAddRadioAccessory=${addOwnedRadioAccessory}
              onEquip=${equipEconomyItem}
              onUnequip=${unequipEconomyItem}
            />
            <p class="profile-label">PROGRESO DE INSIGNIAS</p>
            <${BadgeProgress} points=${profileBadgeProgressPoints} superGoldCount=${profileSuperGoldCount} />
            <div class="profile-exit-actions">
              <button type="button" class="profile-exit-button" onClick=${closeProfile}>SALIR</button>
              ${profileIsSelf && profileAccountId === accountIdFromName(OFFICIAL_ADMIN_NICK) && !isAppAdmin && html`<button type="button" class="profile-admin-open-button" aria-label="Verificar acceso de administrador de P@nd@S" title="Verificar acceso de administrador" onClick=${openAdminPanel}>VERIFICAR ADMIN</button>`}
              ${profileIsSelf && isAppAdmin && html`<button type="button" class="profile-admin-open-button" aria-label="Abrir administración" title="Abrir administración" onClick=${openAdminPanel}>ADMIN</button>`}
              <button type="button" class="logout-session-button profile-logout-button" onClick=${closeAppSession}>CERRAR SESIÓN</button>
            </div>
          </section>
        </div>
      `}
      ${exitConfirmOpen && html`
        <div class="exit-app-backdrop" role="presentation">
          <section class="exit-app-dialog" role="dialog" aria-modal="true" aria-labelledby="exit-app-title">
            <span class="exit-app-mark" aria-hidden="true">↩</span>
            <h2 id="exit-app-title">¿Quieres salir de la app?</h2>
            <p>La app no cerrará tu sesión. Puedes quedarte aquí o confirmar para continuar con el botón atrás.</p>
            <div class="exit-app-actions">
              <button type="button" class="exit-app-stay" onClick=${() => setExitConfirmOpen(false)}>SEGUIR EN LA APP</button>
              <button type="button" class="exit-app-leave" onClick=${() => {
                backNavigationAllowedRef.current = true;
                setExitConfirmOpen(false);
                const guardEntries = backGuardDepthRef.current;
                backGuardDepthRef.current = 0;
                if (guardEntries > 0) window.history.go(-guardEntries);
                else window.history.back();
              }}>SÍ, SALIR</button>
            </div>
          </section>
        </div>
      `}
      ${radioMentionNotification && html`
        <aside class=${`radio-mention-toast ${radioMentionNotification.kind === 'dj-assignment' ? 'radio-dj-assignment-notice' : ''}`} role="status" aria-live="assertive" key=${radioMentionNotification.id}>
          <span class="radio-mention-toast-icon" aria-hidden="true">${radioMentionNotification.kind === 'dj-assignment' ? '🎙' : '@'}</span>
          <span class="radio-mention-toast-copy"><strong>${radioMentionNotification.kind === 'dj-assignment' ? `${radioMentionNotification.senderName} te asignó como DJ` : `${radioMentionNotification.senderName} te mencionó en la radio`}</strong><small>${radioMentionNotification.kind === 'dj-assignment' ? `DJ asignado: ${radioMentionNotification.text}` : radioMentionNotification.text}</small></span>
          <button type="button" aria-label="Cerrar notificación de mención" onClick=${() => {
            setRadioMentionNotification(null);
            if (radioMentionTimerRef.current) window.clearTimeout(radioMentionTimerRef.current);
          }}>×</button>
        </aside>
      `}
    </main>
  `;
}

render(html`<${AppErrorBoundary}><${App} /></${AppErrorBoundary}>`, document.getElementById('app'));
document.getElementById('boot-status')?.remove();
