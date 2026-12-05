import { h, useEffect, useReducer, useRef, useState } from './preact.js';
import htm from './htm.js';

const html = htm.bind(h);
export const DOMINO_ROOM_ID = 'domino-sala-global';
export const DOMINO_ROOM_IDS = Array.from({ length: 5 }, (_, index) => index === 0 ? DOMINO_ROOM_ID : `${DOMINO_ROOM_ID}-${index + 1}`);
const PIPS_TO_WIN = 200;
const MAX_PLAYERS = 4;
const DOMINO_COOLDOWN_MS = 15 * 60 * 1000;
export const DOMINO_RESULT_DISPLAY_MS = 20_000;
const DOMINO_BOT_ADDR = 'domino-maquina-local';
const SOLO_DOMINO_STORAGE_KEY = 'trivia-solo-domino-v1';
const DOMINO_PIP_CELLS = [
  [],
  [[1, 1]],
  [[0, 0], [2, 2]],
  [[0, 0], [1, 1], [2, 2]],
  [[0, 0], [0, 2], [2, 0], [2, 2]],
  [[0, 0], [0, 2], [1, 1], [2, 0], [2, 2]],
  [[0, 0], [0, 2], [1, 0], [1, 2], [2, 0], [2, 2]],
];

export const DOMINO_INITIAL_STATE = {
  roomId: DOMINO_ROOM_ID,
  phase: 'lobby',
  players: [],
  turnQueue: [],
  cooldowns: {},
  winStreaks: {},
  matchPlayers: [],
  matchId: '',
  round: 0,
  lastPlayBy: '',
  lastPlayRoundOpening: false,
  lastPlayOpponentPasses: [],
  lastPlayPassBonusAwarded: false,
  lastPlayId: '',
  lastPlayPassBonusCancelled: false,
  lastPlayPassCancellation: null,
  lastPlayPassCapNotice: null,
  passBonuses: [],
  hands: {},
  stock: [],
  board: [],
  leftEnd: null,
  rightEnd: null,
  openingTile: null,
  openingPlayer: '',
  turn: '',
  passes: 0,
  matchScores: { a: 0, b: 0 },
  roundResult: null,
  matchWinner: null,
  scores: {},
  badgeCounts: {},
};

function readSoloDominoState(addr) {
  try {
    const saved = JSON.parse(window.localStorage.getItem(`${SOLO_DOMINO_STORAGE_KEY}:${encodeURIComponent(String(addr || 'guest'))}`) || 'null');
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return { ...DOMINO_INITIAL_STATE, soloMode: true };
    return { ...DOMINO_INITIAL_STATE, ...saved, roomId: DOMINO_ROOM_ID, soloMode: true };
  } catch { return { ...DOMINO_INITIAL_STATE, soloMode: true }; }
}

export function createDominoSet() {
  const tiles = [];
  for (let left = 0; left <= 6; left++) {
    for (let right = left; right <= 6; right++) tiles.push({ left, right });
  }
  return tiles;
}

export function shuffleDominoTiles(tiles = createDominoSet()) {
  const shuffled = tiles.map((tile) => ({ left: tile.left, right: tile.right }));
  for (let index = shuffled.length - 1; index > 0; index--) {
    const swap = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swap]] = [shuffled[swap], shuffled[index]];
  }
  return shuffled;
}

export function createDominoDeal(players) {
  const tiles = shuffleDominoTiles();
  const hands = {};
  (players || []).forEach((player, index) => {
    hands[player.addr] = tiles.slice(index * 7, (index + 1) * 7);
  });
  return { hands, stock: tiles.slice((players || []).length * 7) };
}

export function dominoPlayableEnds(tile, state) {
  if (!tile || !Array.isArray(state?.board)) return [];
  if (!state.board.length) return ['right'];
  const choices = [];
  if (tile.left === state.leftEnd || tile.right === state.leftEnd) choices.push('left');
  if (tile.left === state.rightEnd || tile.right === state.rightEnd) choices.push('right');
  // Once the opening tile is down, preserve both legal choices even when
  // the exposed values are equal (for example, when an end is a double).
  // The opening placement itself returns 'right' above and never asks.
  return choices;
}

function isValidPlayers(players, expected = null) {
  if (!Array.isArray(players) || ![2, 4].includes(players.length)) return false;
  const addresses = players.map((player) => String(player?.addr || ''));
  if (addresses.some((addr) => !addr) || new Set(addresses).size !== addresses.length) return false;
  return !expected || (expected.length === players.length && expected.every((player, index) => player.addr === players[index].addr));
}

function tileKey(tile) {
  const left = Number(tile?.left);
  const right = Number(tile?.right);
  if (!Number.isInteger(left) || !Number.isInteger(right) || left < 0 || right > 6 || left > right) return '';
  return `${left}-${right}`;
}

function validDeal(players, deal) {
  if (!deal || !deal.hands || !Array.isArray(deal.stock)) return false;
  const allTiles = [];
  for (const player of players) {
    const hand = deal.hands[player.addr];
    if (!Array.isArray(hand) || hand.length !== 7) return false;
    allTiles.push(...hand);
  }
  allTiles.push(...deal.stock);
  if (allTiles.length !== 28) return false;
  const keys = allTiles.map(tileKey);
  return keys.every(Boolean) && new Set(keys).size === 28 && createDominoSet().every((tile) => keys.includes(tileKey(tile)));
}

function findOpeningDouble(players, hands) {
  for (let value = 6; value >= 0; value--) {
    for (const player of players || []) {
      const tile = (hands?.[player.addr] || []).find((candidate) => candidate.left === value && candidate.right === value);
      if (tile) return { addr: player.addr, tile: { left: value, right: value } };
    }
  }
  return null;
}

function createDealWithOpeningDouble(players) {
  let deal = createDominoDeal(players);
  let opening = findOpeningDouble(players, deal.hands);
  for (let attempt = 0; !opening && attempt < 64; attempt++) {
    deal = createDominoDeal(players);
    opening = findOpeningDouble(players, deal.hands);
  }
  // In a two-player deal the highest doubles can all land in the stock. If
  // repeated shuffles still do that, swap one stock double into the first hand.
  if (!opening && players?.length && deal.stock.length && deal.hands?.[players[0].addr]?.length) {
    const stockIndex = deal.stock.findIndex((tile) => tile.left === tile.right);
    if (stockIndex >= 0) {
      const hand = deal.hands[players[0].addr].slice();
      const stock = deal.stock.slice();
      [hand[0], stock[stockIndex]] = [stock[stockIndex], hand[0]];
      deal = { ...deal, hands: { ...deal.hands, [players[0].addr]: hand }, stock };
    }
  }
  return deal;
}

function pipCount(tiles) {
  return (tiles || []).reduce((sum, tile) => sum + Number(tile.left || 0) + Number(tile.right || 0), 0);
}

function teamFor(state, addr) {
  const index = (state.matchPlayers || []).findIndex((player) => player.addr === addr);
  return index < 0 ? '' : state.matchPlayers.length === 2 ? (index === 0 ? 'a' : 'b') : index % 2 === 0 ? 'a' : 'b';
}

function admitDominoWaitlist(state, timestamp = 0) {
  if (!['lobby', 'complete'].includes(state.phase) || !Array.isArray(state.turnQueue) || !state.turnQueue.length) return state;
  const players = [...(state.players || [])];
  const turnQueue = [];
  const cooldowns = state.cooldowns || {};
  for (const queued of state.turnQueue) {
    if (!queued?.addr || players.some((player) => player.addr === queued.addr)) continue;
    if ((Number(cooldowns[queued.addr]) || 0) > timestamp) { turnQueue.push(queued); continue; }
    if (players.length < MAX_PLAYERS) players.push({ addr: queued.addr, name: String(queued.name || 'Jugador').slice(0, 40) || 'Jugador' });
    else turnQueue.push(queued);
  }
  if (players.length === (state.players || []).length && turnQueue.length === state.turnQueue.length) return state;
  return { ...state, players, turnQueue };
}

function finishMatch(state, winningTeam, reason, timestamp) {
  const winningPlayers = (state.matchPlayers || []).filter((player) => teamFor(state, player.addr) === winningTeam);
  if (!winningPlayers.length) return state;
  const losingPlayers = (state.matchPlayers || []).filter((player) => teamFor(state, player.addr) !== winningTeam);
  const abandoned = reason === 'resign';
  const winStreaks = { ...(state.winStreaks || {}) };
  losingPlayers.forEach((player) => { winStreaks[player.addr] = 0; });
  if (!abandoned) winningPlayers.forEach((player) => { winStreaks[player.addr] = (Number(winStreaks[player.addr]) || 0) + 1; });
  const cooldowns = { ...(state.cooldowns || {}) };
  let players = [...(state.players || [])];
  let cooldownUntil = 0;
  const forcedOut = !abandoned && !state.soloMode && winningPlayers.some((player) => winStreaks[player.addr] >= 3);
  if (forcedOut) {
    cooldownUntil = (Number(timestamp) || 0) + DOMINO_COOLDOWN_MS;
    winningPlayers.forEach((player) => { cooldowns[player.addr] = cooldownUntil; });
    const winners = new Set(winningPlayers.map((player) => player.addr));
    players = players.filter((player) => !winners.has(player.addr));
  }
  let scores = { ...(state.scores || {}) };
  const awardPoints = abandoned ? 500 : 300;
  winningPlayers.forEach((player) => {
    const previous = scores[player.addr] || { name: player.name, points: 0 };
    scores[player.addr] = { name: player.name, points: (Number(previous.points) || 0) + awardPoints };
  });
  const result = {
    team: winningTeam,
    players: winningPlayers.map((player) => ({ addr: player.addr, name: player.name })),
    reason, points: awardPoints, cooldownUntil, forcedOut, completedAt: Number(timestamp) || 0,
    passBonuses: Array.isArray(state.passBonuses) ? state.passBonuses.slice() : [],
    winningTile: state.roundResult?.winningTile || null,
  };
  return admitDominoWaitlist({
    ...state, phase: 'complete', players, cooldowns, winStreaks, scores,
    matchWinner: result, roundResult: { ...(state.roundResult || {}), reason, team: winningTeam, matchWinner: true, completedAt: Number(timestamp) || 0 },
    passes: 0, turn: '',
  }, Number(timestamp) || 0);
}

function finishRound(state, reason, winningTeam, bonus = 0, timestamp = 0, winningTile = null) {
  const scores = { ...(state.matchScores || { a: 0, b: 0 }) };
  let points = 0;
  let unplayedPoints = 0;
  const roundBonus = Math.max(0, Number(bonus) || 0);
  if (winningTeam) {
    const losingTeam = winningTeam === 'a' ? 'b' : 'a';
    unplayedPoints = (state.matchPlayers || []).filter((player) => teamFor(state, player.addr) === losingTeam)
      .reduce((sum, player) => sum + pipCount(state.hands?.[player.addr]), 0);
    points = unplayedPoints + roundBonus;
    scores[winningTeam] = (Number(scores[winningTeam]) || 0) + points;
    const next = { ...state, phase: 'roundResult', matchScores: scores, passes: 0, turn: '', roundResult: { reason, team: winningTeam, points, unplayedPoints, bonus: roundBonus, scores, completedAt: Number(timestamp) || 0, passBonuses: Array.isArray(state.passBonuses) ? state.passBonuses.slice() : [], ...(winningTile ? { winningTile: { left: Number(winningTile.left), right: Number(winningTile.right) } } : {}) }, matchWinner: null };
    if (scores[winningTeam] >= PIPS_TO_WIN) return finishMatch(next, winningTeam, reason, timestamp);
    return next;
  }
  return { ...state, phase: 'roundResult', matchScores: scores, passes: 0, turn: '', roundResult: { reason, team: '', points: 0, unplayedPoints: 0, bonus: 0, scores, completedAt: Number(timestamp) || 0, openingNoGoAward: state.openingNoGoAward || null }, matchWinner: null };
}

function advanceTurn(state, addr) {
  const players = state.matchPlayers || [];
  const index = players.findIndex((player) => player.addr === addr);
  return index < 0 ? '' : players[(index + 1) % players.length]?.addr || '';
}

function awardOpponentPassBonus(state, passedByAddr, reason) {
  const matchPlayers = Array.isArray(state.matchPlayers) ? state.matchPlayers : [];
  const lastPlayer = matchPlayers.find((player) => player.addr === state.lastPlayBy);
  const lastTeam = state.lastPlayBy ? teamFor(state, state.lastPlayBy) : '';
  const passer = matchPlayers.find((player) => player.addr === passedByAddr);
  const passerTeam = teamFor(state, passedByAddr);
  const recorded = Array.isArray(state.lastPlayOpponentPasses) ? state.lastPlayOpponentPasses : [];
  if (!lastPlayer || !lastTeam || !passerTeam || !passedByAddr || recorded.includes(passedByAddr)) return state;

  const playId = String(state.lastPlayId || `${lastPlayer.addr}:${state.round}:${Math.max(0, (state.board || []).length - 1)}`);
  const fourPlayerTeams = matchPlayers.length === 4;
  const teammatePassed = fourPlayerTeams && passerTeam === lastTeam && passedByAddr !== lastPlayer.addr;
  if (teammatePassed) {
    const passBonuses = Array.isArray(state.passBonuses) ? state.passBonuses : [];
    const cancelled = passBonuses.filter((award) => award.playId === playId);
    const cancelledPoints = cancelled.reduce((sum, award) => sum + Math.max(0, Number(award.points) || 0), 0);
    const nextPassBonuses = cancelled.length
      ? passBonuses.filter((award) => award.playId !== playId)
      : passBonuses;
    const nextScores = { ...(state.matchScores || { a: 0, b: 0 }) };
    if (cancelledPoints) nextScores[lastTeam] = Math.max(0, (Number(nextScores[lastTeam]) || 0) - cancelledPoints);
    return {
      ...state,
      matchScores: cancelledPoints ? nextScores : state.matchScores,
      lastPlayOpponentPasses: [...recorded, passedByAddr],
      lastPlayPassBonusCancelled: true,
      lastPlayPassCancellation: {
        playId,
        passedBy: passedByAddr,
        passedByName: String(passer?.name || 'Jugador'),
        playedBy: lastPlayer.addr,
        playedByName: String(lastPlayer.name || 'Jugador'),
        points: cancelledPoints,
      },
      lastPlayPassCapNotice: null,
      passBonuses: nextPassBonuses,
    };
  }

  if (passerTeam === lastTeam || state.lastPlayPassBonusCancelled) {
    return { ...state, lastPlayOpponentPasses: [...recorded, passedByAddr] };
  }

  const currentTeamScore = Math.max(0, Number(state.matchScores?.[lastTeam]) || 0);
  if (currentTeamScore >= 180) {
    return {
      ...state,
      lastPlayOpponentPasses: [...recorded, passedByAddr],
      lastPlayPassCapNotice: {
        playId,
        team: lastTeam,
        teamScore: currentTeamScore,
        passedByName: String(passer?.name || 'Jugador'),
        playedByName: String(lastPlayer.name || 'Jugador'),
      },
    };
  }

  const award = {
    addr: lastPlayer.addr,
    name: String(lastPlayer.name || 'Jugador'),
    team: lastTeam,
    points: 30,
    reason,
    passedBy: passedByAddr,
    passedByName: String(passer?.name || 'Jugador'),
    playId,
  };
  return {
    ...state,
    matchScores: {
      ...(state.matchScores || { a: 0, b: 0 }),
      [lastTeam]: currentTeamScore + 30,
    },
    lastPlayOpponentPasses: [...recorded, passedByAddr],
    lastPlayPassBonusAwarded: true,
    lastPlayPassCapNotice: null,
    passBonuses: [...(Array.isArray(state.passBonuses) ? state.passBonuses : []), award],
  };
}

function isCurrentTurnAction(state, payload) {
  return (!payload.matchId || payload.matchId === state.matchId)
    && (!Number.isInteger(payload.round) || payload.round === state.round);
}

function placeTile(state, payload) {
  const addr = String(payload._from || '');
  if (state.phase !== 'playing' || addr !== state.turn || !isCurrentTurnAction(state, payload)) return state;
  const hand = state.hands?.[addr] || [];
  const handIndex = hand.findIndex((tile) => tile.left === payload.tile?.left && tile.right === payload.tile?.right);
  const tile = hand[handIndex];
  const side = payload.side === 'left' ? 'left' : payload.side === 'right' ? 'right' : '';
  if (!tile || !side || !dominoPlayableEnds(tile, state).includes(side)) return state;
  if (!state.board.length && state.openingTile
    && (addr !== state.openingPlayer || tileKey(tile) !== tileKey(state.openingTile))) return state;

  let oriented = { left: tile.left, right: tile.right };
  let leftEnd = state.leftEnd;
  let rightEnd = state.rightEnd;
  if (!state.board.length) {
    leftEnd = tile.left;
    rightEnd = tile.right;
  } else if (side === 'left') {
    if (tile.right === state.leftEnd) oriented = { left: tile.left, right: tile.right };
    else oriented = { left: tile.right, right: tile.left };
    leftEnd = oriented.left;
  } else {
    if (tile.left === state.rightEnd) oriented = { left: tile.left, right: tile.right };
    else oriented = { left: tile.right, right: tile.left };
    rightEnd = oriented.right;
  }
  const nextHand = hand.filter((_, index) => index !== handIndex);
  const hands = { ...state.hands, [addr]: nextHand };
  const board = side === 'left' ? [oriented, ...state.board] : [...state.board, oriented];
  const nextTurn = advanceTurn(state, addr);
  let next = {
    ...state, hands, board, leftEnd, rightEnd, passes: 0, turn: nextTurn,
    lastPlayBy: addr,
    lastPlayRoundOpening: state.board.length === 0,
    lastPlayOpponentPasses: [],
    lastPlayPassBonusAwarded: false,
    lastPlayId: `${addr}:${Number(payload._ts) || 0}:${state.round}:${state.board.length}`,
    lastPlayPassBonusCancelled: false,
    lastPlayPassCancellation: null,
    lastPlayPassCapNotice: null,
  };
  if (!nextHand.length) {
    const capicua = state.board.length > 0 && (
      (tile.left === state.leftEnd && tile.right === state.rightEnd)
      || (tile.right === state.leftEnd && tile.left === state.rightEnd)
    );
    return finishRound(next, capicua ? 'capicua' : 'domino', teamFor(state, addr), capicua ? 25 : 0, payload._ts, oriented);
  }


  return next;
}

export function dominoReducer(state, payload) {
  if (!payload) return state;
  const roomId = String(payload.roomId || state.roomId || DOMINO_ROOM_ID);
  if (!DOMINO_ROOM_IDS.includes(roomId)) return state;
  if (payload.type === '__reset__') return { ...DOMINO_INITIAL_STATE, roomId };
  if (payload.type === 'badgeCycleReset') {
    const cycle = String(payload.cycle || '');
    if (payload.verifiedBadgeCycleReset !== true || payload.resetScoreboards !== true
      || !cycle || (state.scoreResetCycle && String(state.scoreResetCycle) >= cycle)) return state;
    return { ...state, scores: {}, scoreResetCycle: cycle };
  }
  if (state.roomId !== roomId) state = { ...DOMINO_INITIAL_STATE, ...state, roomId };

  if (payload.type === 'dominoQueueJoin') {
    const addr = String(payload._from || '');
    if (!addr || (state.players || []).some((player) => player.addr === addr)
      || (state.turnQueue || []).some((player) => player.addr === addr)
      || (Number(state.cooldowns?.[addr]) || 0) > Number(payload._ts || 0)) return state;
    return admitDominoWaitlist({ ...state, turnQueue: [...(state.turnQueue || []), {
      addr, name: String(payload.name || 'Jugador').trim().slice(0, 40) || 'Jugador',
    }] }, Number(payload._ts) || 0);
  }

  if (payload.type === 'dominoQueueLeave') {
    if (!payload._from || !(state.turnQueue || []).some((player) => player.addr === payload._from)) return state;
    return { ...state, turnQueue: state.turnQueue.filter((player) => player.addr !== payload._from) };
  }

  if (payload.type === 'dominoJoin') {
    const addr = String(payload._from || '');
    if (!addr || !['lobby', 'complete'].includes(state.phase)
      || (state.players || []).some((player) => player.addr === addr)
      || (Number(state.cooldowns?.[addr]) || 0) > Number(payload._ts || 0)) return state;
    const name = String(payload.name || 'Jugador').trim().slice(0, 40) || 'Jugador';
    if ((state.players || []).length >= MAX_PLAYERS) return state;
    const cooldowns = { ...(state.cooldowns || {}) };
    delete cooldowns[addr];
    const turnQueue = (state.turnQueue || []).filter((player) => player.addr !== addr);
    return admitDominoWaitlist({ ...state, phase: state.phase, matchWinner: state.phase === 'lobby' ? null : state.matchWinner,
      roundResult: state.phase === 'lobby' ? null : state.roundResult, cooldowns, turnQueue,
      players: [...(state.players || []), { addr, name }] }, Number(payload._ts) || 0);
  }

  if (payload.type === 'dominoLeave') {
    const addr = String(payload._from || '');
    if (!addr || !['lobby', 'complete'].includes(state.phase)) return state;
    if ((state.turnQueue || []).some((player) => player.addr === addr)) {
      return { ...state, turnQueue: state.turnQueue.filter((player) => player.addr !== addr) };
    }
    if (!(state.players || []).some((player) => player.addr === addr)) return state;
    return admitDominoWaitlist({ ...state, phase: 'lobby', players: state.players.filter((player) => player.addr !== addr),
      matchPlayers: (state.matchPlayers || []).filter((player) => player.addr !== addr), matchWinner: null, roundResult: null }, Number(payload._ts) || 0);
  }

  if (payload.type === 'dominoResign') {
    const addr = String(payload._from || '');
    if (!['playing', 'roundResult'].includes(state.phase) || !(state.matchPlayers || []).some((player) => player.addr === addr)) return state;
    const team = teamFor(state, addr);
    if (!team) return state;
    return finishMatch({ ...state, roundResult: { ...(state.roundResult || {}), reason: 'resign', team: team === 'a' ? 'b' : 'a', points: 0 } }, team === 'a' ? 'b' : 'a', 'resign', payload._ts);
  }

  if (payload.type === 'dominoReturnLobby') {
    if (state.phase !== 'complete' || !(state.matchPlayers || []).some((player) => player.addr === payload._from)
      || (payload.matchId && payload.matchId !== state.matchId)) return state;
    return admitDominoWaitlist({
      ...state, phase: 'lobby', matchPlayers: [], matchId: '', round: 0,
      hands: {}, stock: [], board: [], leftEnd: null, rightEnd: null, turn: '', passes: 0,
      matchScores: { a: 0, b: 0 }, roundResult: null, matchWinner: null,
    }, Number(payload._ts) || 0);
  }

  if (payload.type === 'dominoStart' || payload.type === 'dominoNewMatch' || payload.type === 'dominoNextRound') {
    const players = Array.isArray(payload.players) ? payload.players.map((player) => ({
      addr: String(player?.addr || ''), name: String(player?.name || 'Jugador').trim().slice(0, 40) || 'Jugador',
    })) : [];
    const expectedPhase = payload.type === 'dominoStart' ? 'lobby'
      : payload.type === 'dominoNewMatch' ? 'complete' : 'roundResult';
    const expectedPlayers = payload.type === 'dominoStart' || payload.type === 'dominoNewMatch' ? state.players : state.matchPlayers;
    if (state.phase !== expectedPhase || !players.some((player) => player.addr === payload._from)
      || !isValidPlayers(players, expectedPlayers)
      || !isValidPlayers(players, players.length === 2 || players.length === 4 ? players : null)
      || !payload.matchId || !validDeal(players, payload.deal)
      || players.some((player) => (Number(state.cooldowns?.[player.addr]) || 0) > Number(payload._ts || 0))) return state;
    const isNewMatch = payload.type !== 'dominoNextRound';
    const opening = isNewMatch ? findOpeningDouble(players, payload.deal.hands) : null;
    if (isNewMatch && !opening) return state;
    const round = payload.type === 'dominoNextRound' ? state.round + 1 : 1;
    const preservedScores = payload.type === 'dominoNextRound' ? state.matchScores : { a: 0, b: 0 };
    const startingIndex = payload.type === 'dominoNextRound' ? (round - 1) % players.length : 0;
    return {
      ...state,
      phase: 'playing', players: payload.type === 'dominoStart' ? players : state.players,
      matchPlayers: players, matchId: String(payload.matchId), round,
      lastPlayBy: '', lastPlayRoundOpening: false, lastPlayOpponentPasses: [],
      lastPlayPassBonusAwarded: false, lastPlayId: '', lastPlayPassBonusCancelled: false,
      lastPlayPassCancellation: null, lastPlayPassCapNotice: null, passBonuses: [],
      hands: Object.fromEntries(players.map((player) => [player.addr, payload.deal.hands[player.addr].map((tile) => ({ ...tile }))])),
      stock: payload.deal.stock.map((tile) => ({ ...tile })), board: [], leftEnd: null, rightEnd: null,
      openingTile: opening?.tile || null, openingPlayer: opening?.addr || '',
      turn: opening?.addr || players[startingIndex].addr, passes: 0, matchScores: preservedScores || { a: 0, b: 0 },
      roundResult: null, matchWinner: null,
    };
  }

  if (payload.type === 'dominoPlay') return placeTile(state, payload);

  if (payload.type === 'dominoDraw') {
    const addr = String(payload._from || '');
    const hand = state.hands?.[addr] || [];
    if (state.phase !== 'playing' || addr !== state.turn || !isCurrentTurnAction(state, payload)
      || state.matchPlayers.length !== 2 || !state.stock.length
      || hand.some((tile) => dominoPlayableEnds(tile, state).length)) return state;
    const drawn = {
      ...state,
      hands: { ...state.hands, [addr]: [...hand, state.stock[0]] },
      stock: state.stock.slice(1),
    };
    // In a two-player game, drawing is the forced-pass equivalent: credit the
    // player who made the last play once, including after the opening tile.
    return awardOpponentPassBonus(drawn, addr, 'opponent-draw');
  }

  if (payload.type === 'dominoPass') {
    const addr = String(payload._from || '');
    const hand = state.hands?.[addr] || [];
    if (state.phase !== 'playing' || addr !== state.turn || !isCurrentTurnAction(state, payload)
      || !(state.matchPlayers || []).some((player) => player.addr === addr)) return state;
    const hasPlayableTile = hand.some((tile) => dominoPlayableEnds(tile, state).length);
    // A player must use a legal tile when one is available. Passing is only
    // valid after the draw pile is empty in a two-player game, or when no
    // playable tile exists in a four-player game (which has no draw pile).
    if (hasPlayableTile || (state.matchPlayers.length === 2 && state.stock.length > 0)) return state;
    const passes = state.passes + 1;
    const nextState = awardOpponentPassBonus({
      ...state,
      passes,
      turn: advanceTurn(state, addr),
    }, addr, 'opponent-pass');
    if (passes >= state.matchPlayers.length) {
      const noPlayerCanMatchAnEnd = (state.matchPlayers || []).every((player) => (
        !(state.hands?.[player.addr] || []).some((candidate) => dominoPlayableEnds(candidate, state).length > 0)
      ));
      if (!noPlayerCanMatchAnEnd) return state;
      const teamTotals = { a: 0, b: 0 };
      (state.matchPlayers || []).forEach((player) => { teamTotals[teamFor(state, player.addr)] += pipCount(state.hands?.[player.addr]); });
      if (teamTotals.a === teamTotals.b) return finishRound(nextState, 'blockedTie', '', 0, payload._ts);
      const winningTeam = teamTotals.a < teamTotals.b ? 'a' : 'b';
      const losingTeam = winningTeam === 'a' ? 'b' : 'a';
      return finishRound(nextState, 'blocked', winningTeam, 0, payload._ts);
    }
    return nextState;
  }
  return state;
}

function pipTotalForTeam(state, team) {
  return (state.matchPlayers || []).filter((player) => teamFor(state, player.addr) === team)
    .reduce((sum, player) => sum + pipCount(state.hands?.[player.addr]), 0);
}

function DominoTile({ tile, label = '', vertical = false, className = '' }) {
  const isVertical = !!vertical;
  const renderHalf = (value, side) => html`<span class="domino-half" aria-hidden="true"><span class="domino-pips">
    ${(DOMINO_PIP_CELLS[Number(value)] || []).map(([row, column], index) => html`<i class="domino-pip" style=${{ gridRow: row + 1, gridColumn: column + 1 }} key=${`${side}-${index}`}></i>`)}
  </span></span>`;
  return html`<span class=${`domino-tile ${isVertical ? 'is-vertical' : 'is-horizontal'} ${className}`} role="img" aria-label=${label || `${tile.left} y ${tile.right}`}>${renderHalf(tile.left, 'left')}<i class="domino-divider" aria-hidden="true"></i>${renderHalf(tile.right, 'right')}</span>`;
}

export function DominoRoom({ state = DOMINO_INITIAL_STATE, roomId = DOMINO_ROOM_ID, roomPlayers = [], addr, name, solo = false, spectator = false, nameStyleFor = () => ({}), onOpenProfile = () => {}, onAction, onAbandonControl }) {
  const me = String(addr || '');
  const [localGame, dispatchLocal] = useReducer(dominoReducer, addr, readSoloDominoState);
  const [now, setNow] = useState(Date.now());
  const [turnActionPending, setTurnActionPending] = useState(null);
  const [turnActionNotice, setTurnActionNotice] = useState('');
  const [pendingPlacement, setPendingPlacement] = useState(null);
  const [roomOpen, setRoomOpen] = useState(false);
  const [tilesPerRow, setTilesPerRow] = useState(6);
  const [boardViewport, setBoardViewport] = useState({ width: 0, height: 0 });
  const boardWrapRef = useRef(null);
  const onActionRef = useRef(onAction);
  onActionRef.current = onAction;
  const game = solo ? localGame : (state || DOMINO_INITIAL_STATE);
  useEffect(() => {
    if (game.phase !== 'playing' || !boardWrapRef.current) return undefined;
    const element = boardWrapRef.current;
    const measure = () => {
      const style = window.getComputedStyle(element);
      const horizontalPadding = (Number.parseFloat(style.paddingLeft) || 0) + (Number.parseFloat(style.paddingRight) || 0);
      const verticalPadding = (Number.parseFloat(style.paddingTop) || 0) + (Number.parseFloat(style.paddingBottom) || 0);
      const rowGap = Number.parseFloat(style.rowGap) || 0;
      const next = {
        width: Math.max(1, element.clientWidth - horizontalPadding),
        height: Math.max(1, element.clientHeight - verticalPadding - rowGap),
      };
      setBoardViewport((current) => Math.abs(current.width - next.width) < 1 && Math.abs(current.height - next.height) < 1 ? current : next);
    };
    measure();
    if (typeof ResizeObserver === 'function') {
      const observer = new ResizeObserver(measure);
      observer.observe(element);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [game.phase, game.round]);
  const profileButton = (player, suffix = '') => html`<button type="button" class="profile-link" style=${nameStyleFor(player?.addr)} title=${`Ver perfil de ${player?.name || 'Jugador'}`} onClick=${() => onOpenProfile(player?.addr, player?.name || 'Jugador')}>${player?.name || 'Jugador'}${suffix}</button>`;

  useEffect(() => {
    setPendingPlacement(null);
  }, [game.matchId, game.round, game.turn, game.board.length]);

  useEffect(() => {
    if (!turnActionPending) return undefined;
    const pending = turnActionPending;
    const acknowledged = pending.type === 'dominoPlay'
      ? game.board.length > pending.boardLength || game.phase !== 'playing'
      : pending.type === 'dominoDraw'
        ? game.stock.length < pending.stockLength
        : pending.type === 'dominoPass'
          ? game.turn !== pending.turn || game.phase !== 'playing'
          : false;
    if (acknowledged || game.matchId !== pending.matchId || game.round !== pending.round || game.phase !== 'playing') {
      setTurnActionPending(null);
      if (acknowledged) setTurnActionNotice('');
      return undefined;
    }
    const timer = window.setTimeout(() => {
      setTurnActionPending((current) => current === pending ? null : current);
      setTurnActionNotice('La sala no confirmó la jugada. Puedes intentarlo de nuevo.');
    }, 7_000);
    return () => window.clearTimeout(timer);
  }, [turnActionPending, game.board.length, game.stock.length, game.turn, game.phase, game.matchId, game.round]);

  useEffect(() => {
    if (!solo) return;
    try {
      window.localStorage.setItem(`${SOLO_DOMINO_STORAGE_KEY}:${encodeURIComponent(String(me || 'guest'))}`, JSON.stringify(localGame));
    } catch { /* Local practice remains playable if storage is unavailable. */ }
  }, [solo, me, localGame]);

  useEffect(() => {
    if (!solo || !me) return;
    dispatchLocal({ type: 'dominoJoin', roomId: DOMINO_ROOM_ID, name: name || 'Jugador', _from: me, _ts: Date.now() });
    dispatchLocal({ type: 'dominoJoin', roomId: DOMINO_ROOM_ID, name: 'Máquina', _from: DOMINO_BOT_ADDR, _ts: Date.now() + 1 });
  }, [solo, me, name]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const players = game.players || [];
  const matchPlayers = game.matchPlayers || [];
  const isSeated = players.some((player) => player.addr === me);
  const isMatchPlayer = matchPlayers.some((player) => player.addr === me);
  const isTurn = game.phase === 'playing' && game.turn === me && isMatchPlayer && (!spectator || isSeated);
  const hand = game.hands?.[me] || [];
  const orderedHand = hand.slice().sort((a, b) => a.left - b.left || a.right - b.right);
  const openingTile = game.board.length === 0 ? game.openingTile : null;
  const playable = hand.flatMap((tile, index) => {
    const isRequiredOpening = !openingTile
      || (game.openingPlayer === me && tileKey(tile) === tileKey(openingTile));
    return isRequiredOpening
      ? dominoPlayableEnds(tile, game).map((side) => ({ tile, side, index }))
      : [];
  });
  const canDrawFromStock = matchPlayers.length === 2;
  const scores = game.matchScores || { a: 0, b: 0 };
  const teamA = matchPlayers.filter((player) => teamFor(game, player.addr) === 'a');
  const teamB = matchPlayers.filter((player) => teamFor(game, player.addr) === 'b');
  const hasTeams = (matchPlayers.length || players.length) === 4;
  const myTeam = teamFor(game, me);
  const roundWinnerPlayers = game.roundResult?.team
    ? matchPlayers.filter((player) => teamFor(game, player.addr) === game.roundResult.team)
    : [];
  const roundWinnerNames = roundWinnerPlayers.map((player) => player.name || 'Jugador').join(' y ');
  const roundPlayName = game.roundResult?.reason === 'capicua' ? 'Capicúa'
    : game.roundResult?.reason === 'domino' ? 'Dominó'
      : game.roundResult?.reason === 'blocked' ? 'Tranque'
        : game.roundResult?.reason === 'blockedTie' ? 'Tranque empatado'
          : game.roundResult?.reason === 'resign' ? 'Abandono' : 'Ronda';
  const passBonusDescription = (bonuses) => (Array.isArray(bonuses) ? bonuses : [])
    .map((award) => `${award.passedByName || 'Un jugador'} ${award.reason === 'opponent-draw' ? 'robó del pozo' : 'pasó'} · +${Number(award.points) || 30} puntos para ${award.name || 'Jugador'}`)
    .join(' · ');
  const renderDominoBonusNotice = (bonuses, capicua, winners = []) => {
    const passAwards = Array.isArray(bonuses) ? bonuses : [];
    if (!passAwards.length && !capicua) return null;
    const winnerNames = (Array.isArray(winners) ? winners : []).map((player) => player.name || 'Jugador').join(' y ');
    return html`<div class="domino-bonus-notice" role="status" aria-label="Bonificaciones de la ronda">
      ${capicua && html`<span class="domino-bonus-item is-capicua"><strong>+25</strong><b>CAPICÚA</b><small>${winnerNames ? `Ganó ${winnerNames} al cerrar la cadena por ambos extremos.` : 'Bonificación por cerrar la cadena por ambos extremos.'}</small></span>`}
      ${passAwards.map((award, index) => html`<span class="domino-bonus-item is-pass" key=${`${award.addr || award.name}-${award.passedBy || index}-${index}`}>
        <strong>+${Number(award.points) || 30}</strong><b>BONO POR PASE</b>
        <small>${award.passedByName ? `${award.passedByName} ${award.reason === 'opponent-draw' ? 'robó del pozo' : 'pasó'}; ${award.name || 'Jugador'} recibe +${Number(award.points) || 30} puntos.` : `${award.name || 'Jugador'} recibe +${Number(award.points) || 30} puntos por el pase rival.`}</small>
      </span>`)}
    </div>`;
  };
  const matchWinnerNames = (game.matchWinner?.players || []).map((player) => player.name || 'Jugador').join(' y ');
  const matchPlayName = game.matchWinner?.reason === 'capicua' ? 'Capicúa'
    : game.matchWinner?.reason === 'domino' ? 'Dominó'
      : game.matchWinner?.reason === 'blocked' ? 'Tranque'
        : game.matchWinner?.reason === 'resign' ? 'Abandono' : 'Ronda';
  const currentTurnPlayer = matchPlayers.find((player) => player.addr === game.turn);
  const atHome = game.phase === 'lobby' || game.phase === 'complete';
  const turnQueue = game.turnQueue || [];
  const queuedForTurn = turnQueue.some((player) => player.addr === me);
  const cooldownUntil = Number(game.cooldowns?.[me]) || 0;
  const coolingDown = cooldownUntil > now;
  const board = Array.isArray(game.board) ? game.board : [];
  const boardWidth = Math.max(1, boardViewport.width || 280);
  const boardWrapStyle = boardWrapRef.current ? window.getComputedStyle(boardWrapRef.current) : null;
  const boardTileCell = Math.max(1, Number.parseFloat(boardWrapStyle?.getPropertyValue('--domino-tile-width')) || 36);
  const boardTileHeight = Math.max(1, Number.parseFloat(boardWrapStyle?.getPropertyValue('--domino-tile-height')) || 36);
  const columnsForFixedTiles = Math.max(1, Math.min(Math.max(1, board.length), Math.floor(boardWidth / boardTileCell)));
  const boardLayout = {
    columns: columnsForFixedTiles,
    rows: Math.max(1, Math.ceil(board.length / columnsForFixedTiles)),
    cellWidth: boardTileCell,
    cellHeight: boardTileHeight,
  };
  const boardRows = [];
  let boardOffset = 0;
  let boardDirection = 1;
  let boardColumn = 0;
  while (boardOffset < board.length) {
    const capacity = Math.max(1, boardLayout.columns);
    const tileCount = Math.min(capacity, board.length - boardOffset);
    const endColumn = boardColumn + boardDirection * (tileCount - 1);
    boardRows.push({
      tiles: board.slice(boardOffset, boardOffset + tileCount).map((tile, offset) => ({ tile, index: boardOffset + offset })),
      reversed: boardDirection < 0,
      startColumn: boardColumn,
      endColumn,
      afterTurn: boardOffset + tileCount < board.length,
    });
    boardOffset += tileCount;
    boardColumn = endColumn;
    boardDirection *= -1;
  }
  const boardMinColumn = boardRows.length
    ? Math.min(...boardRows.map((row) => Math.min(row.startColumn, row.endColumn)))
    : 0;
  const boardMaxColumn = boardRows.length
    ? Math.max(...boardRows.map((row) => Math.max(row.startColumn, row.endColumn)))
    : 0;
  const boardColumnShift = -boardMinColumn;
  const boardColumns = Math.max(1, boardLayout.columns);
  boardRows.forEach((row) => {
    row.gridColumnStart = Math.min(row.startColumn, row.endColumn) + boardColumnShift + 1;
  });
  const emit = (type, extra = {}) => {
    const turnAction = ['dominoPlay', 'dominoDraw', 'dominoPass'].includes(type);
    if (turnAction && turnActionPending) return;
    const payload = {
      type,
      roomId: solo ? DOMINO_ROOM_ID : roomId,
      ...(turnAction ? { matchId: game.matchId, round: game.round } : {}),
      ...extra,
    };
    if (turnAction) {
      setTurnActionNotice('');
      setTurnActionPending({
        type, matchId: game.matchId, round: game.round, turn: game.turn,
        boardLength: game.board.length, stockLength: game.stock.length,
      });
    }
    if (solo) dispatchLocal({ ...payload, _from: me, _ts: Date.now() });
    else onActionRef.current?.(payload);
  };
  useEffect(() => {
    const canAbandon = ['playing', 'roundResult'].includes(game.phase) && (solo || isMatchPlayer);
    onAbandonControl?.(canAbandon ? () => emit('dominoResign') : null);
    return () => onAbandonControl?.(null);
  }, [onAbandonControl, solo, game.phase, isMatchPlayer, roomId, me]);
  const canStart = game.phase === 'lobby' && (players.length === 2 || players.length === 4);
  const matchId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const dealAndStart = (type) => {
    const roster = type === 'dominoNextRound' ? matchPlayers : players;
    const deal = type === 'dominoNextRound'
      ? createDominoDeal(roster)
      : createDealWithOpeningDouble(roster);
    emit(type, { matchId: matchId(), players: roster, deal });
  };

  useEffect(() => {
    if (!boardWrapRef.current || game.phase !== 'playing') return undefined;
    const element = boardWrapRef.current;
    const updateCapacity = () => {
      const style = window.getComputedStyle(element);
      const tileWidth = Number.parseFloat(style.getPropertyValue('--domino-tile-width')) || 48;
      const gap = Number.parseFloat(style.getPropertyValue('--domino-row-gap')) || 4;
      const horizontalPadding = (Number.parseFloat(style.paddingLeft) || 0) + (Number.parseFloat(style.paddingRight) || 0);
      const availableWidth = Math.max(0, element.clientWidth - horizontalPadding);
      const next = Math.max(2, Math.floor((availableWidth + gap) / (tileWidth + gap)));
      setTilesPerRow((current) => current === next ? current : next);
    };
    updateCapacity();
    if (typeof ResizeObserver === 'function') {
      const observer = new ResizeObserver(updateCapacity);
      observer.observe(element);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', updateCapacity);
    return () => window.removeEventListener('resize', updateCapacity);
  }, [game.phase]);

  useEffect(() => {
    if (!boardWrapRef.current || game.phase !== 'playing') return undefined;
    const element = boardWrapRef.current;
    const updateCapacity = () => {
      const style = window.getComputedStyle(element);
      const tileWidth = Number.parseFloat(style.getPropertyValue('--domino-tile-width')) || 48;
      const gap = Number.parseFloat(style.getPropertyValue('--domino-row-gap')) || 4;
      const horizontalPadding = (Number.parseFloat(style.paddingLeft) || 0) + (Number.parseFloat(style.paddingRight) || 0);
      const availableWidth = Math.max(0, element.clientWidth - horizontalPadding);
      const next = Math.max(2, Math.floor((availableWidth + gap) / (tileWidth + gap)));
      setTilesPerRow((current) => current === next ? current : next);
    };
    updateCapacity();
    if (typeof ResizeObserver === 'function') {
      const observer = new ResizeObserver(updateCapacity);
      observer.observe(element);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', updateCapacity);
    return () => window.removeEventListener('resize', updateCapacity);
  }, [game.phase]);

  useEffect(() => {
    if (!solo || !game.matchId || !['roundResult', 'complete'].includes(game.phase)) return undefined;
    const completedAt = game.phase === 'complete'
      ? Number(game.matchWinner?.completedAt || game.roundResult?.completedAt) || 0
      : Number(game.roundResult?.completedAt) || 0;
    if (!completedAt) return undefined;
    const resultPhase = game.phase;
    const completedMatchId = game.matchId;
    const timer = window.setTimeout(() => {
      if (resultPhase === 'roundResult') dealAndStart('dominoNextRound');
      else emit('dominoReturnLobby', { matchId: completedMatchId });
    }, Math.max(0, completedAt + DOMINO_RESULT_DISPLAY_MS - Date.now()));
    return () => window.clearTimeout(timer);
  }, [solo, game.phase, game.matchId, game.round, game.roundResult?.completedAt,
    game.matchWinner?.completedAt]);

  const requestSeat = () => {
    if (solo || isSeated || (coolingDown && !queuedForTurn)) return;
    if (queuedForTurn) emit('dominoQueueLeave');
    else if (players.length >= MAX_PLAYERS || ['playing', 'roundResult'].includes(game.phase)) emit('dominoQueueJoin', { name });
    else emit('dominoJoin', { name });
  };

  useEffect(() => {
    if (!solo || game.phase !== 'playing' || game.turn !== DOMINO_BOT_ADDR) return undefined;
    const timer = window.setTimeout(() => {
      const handNow = game.hands?.[DOMINO_BOT_ADDR] || [];
      const move = handNow.flatMap((tile) => dominoPlayableEnds(tile, game).map((side) => ({ tile, side })))[0];
      if (move) emit('dominoPlay', move);
      else if (game.stock.length) emit('dominoDraw');
      else emit('dominoPass');
    }, 650);
    return () => window.clearTimeout(timer);
  }, [solo, game.phase, game.turn, game.round, game.stock.length, game.board.length, game.hands?.[DOMINO_BOT_ADDR]]);

  return html`<section class="question-card domino-card" aria-live="polite">
    <header class="domino-heading">
      <div class="domino-heading-copy"><span class="domino-kicker">DOMINÓ · ${solo ? 'PRÁCTICA LOCAL' : spectator && !isSeated ? 'ESPECTADOR' : game.phase === 'playing' ? 'RONDA EN CURSO' : '2 O 4 JUGADORES'}</span>
        <strong class="domino-round-status">${game.phase === 'playing' ? `Ronda ${game.round} · ${game.stock.length} en pozo` : game.phase === 'roundResult' ? 'Ronda terminada' : game.phase === 'complete' ? 'Partida ganada' : 'Mesa de dominó'}</strong>
      </div>

    </header>

    ${atHome ? html`
      <div class="domino-lobby">
        ${game.phase === 'complete' ? html`
          <div class="domino-result-compact" role="status" aria-live="polite">
            <strong class="domino-result-title">${game.matchWinner?.reason === 'resign' ? `¡${matchWinnerNames} ganó!` : `¡${matchWinnerNames} dominó!`}</strong>
            ${game.matchWinner?.winningTile && html`<div class="domino-winning-tile"><${DominoTile} tile=${game.matchWinner.winningTile} vertical=${true} /></div>`}
            ${game.roundResult && html`<span class="domino-result-points">${Math.max(0, Number(game.roundResult.unplayedPoints) || 0)} puntos en fichas sin jugar</span>`}
            <span class="domino-result-points">+${Number(game.matchWinner?.points) || (game.matchWinner?.reason === 'resign' ? 500 : 300)} puntos por ganar la partida</span>
          </div>
        ` : html`
          <div class="domino-lobby-copy"><strong>${solo ? 'Práctica local contra la máquina' : 'Primero en llegar a 200 gana'}</strong>${solo && html`<span>Puntos y resultados de esta práctica solo se guardan localmente.</span>`}</div>
          <div class="domino-seat-list">
            ${Array.from({ length: 4 }, (_, index) => {
              const player = players[index];
              return html`<div class=${`domino-seat ${player?.addr === me ? 'is-self' : ''}`} key=${index}><b>${index + 1}.</b><span>${player ? profileButton(player, player.addr === me ? ' · tú' : '') : 'Puesto libre'}</span><small>${player ? (players.length === 4 ? `Equipo ${index % 2 === 0 ? 'A' : 'B'}` : `Jugador ${index + 1}`) : '—'}</small></div>`;
            })}
          </div>
          ${turnQueue.length > 0 && html`<div class="domino-turn-queue"><strong>EN COLA</strong><div>${turnQueue.map((player, index) => html`<span key=${player.addr}>${index + 1}. ${profileButton(player, player.addr === me ? ' · tú' : '')}</span>`)}</div></div>`}
          <div class="domino-actions">
            ${!isSeated && !solo && html`<button type="button" class="domino-primary" disabled=${coolingDown} onClick=${requestSeat}>${queuedForTurn ? 'CANCELAR TURNO' : coolingDown ? `ESPERA ${Math.ceil((cooldownUntil - now) / 60000)} MIN` : players.length >= 4 ? 'PEDIR TURNO' : 'UNIRME A LA MESA'}</button>`}
            ${isSeated && html`<button type="button" class="domino-secondary" onClick=${() => emit('dominoLeave')}>SALIR DE LA MESA</button>`}
            ${isSeated && html`<button type="button" class="domino-primary" disabled=${!canStart} onClick=${() => dealAndStart('dominoStart')}>REPARTIR · ${players.length === 2 || players.length === 4 ? 'INICIAR' : 'SE NECESITAN 2 O 4'}</button>`}
          </div>
          <span class="domino-status" role="status">${solo ? 'Elige INICIAR para repartir las fichas.' : coolingDown ? `Tu racha te da una pausa hasta que pasen 15 minutos; quedan ${Math.ceil((cooldownUntil - now) / 60000)} min.` : players.length === 1 ? 'Esperando a otro jugador.' : players.length === 3 ? 'Con tres jugadores, espera a que se una el cuarto o alguien salga.' : players.length === 0 ? 'Únete a la mesa para jugar; también puedes mirar.' : players.length === 2 ? 'Duelo listo para comenzar.' : players.length === 4 ? 'Mesa completa: los puestos 1 y 3 forman el equipo A.' : `${players.length}/4 jugadores en sala.`}</span>
        `}
      </div>
    ` : html`
      <div class=${`domino-game-area ${game.phase === 'roundResult' ? 'is-domino-result' : ''}`}>
        ${game.phase === 'playing' && html`<div class="domino-teams" aria-label="Marcador por equipos">
          <div class=${`domino-team ${myTeam === 'a' ? 'is-self-team' : ''}`}>
            <span class="domino-team-names">${teamA.map((player, index) => html`${index ? ' · ' : ''}${profileButton(player)}`)}</span>
            <strong class="domino-team-title"><b class="domino-team-score">${Number(scores.a) || 0}</b></strong>

          </div>
          <div class=${`domino-team ${myTeam === 'b' ? 'is-self-team' : ''}`}>
            <span class="domino-team-names">${teamB.map((player, index) => html`${index ? ' · ' : ''}${profileButton(player)}`)}</span>
            <strong class="domino-team-title"><b class="domino-team-score">${Number(scores.b) || 0}</b></strong>

          </div>
        </div>`}
        ${game.phase === 'playing' ? html`
          <div class="domino-turn-line" role="status"><span class=${`domino-turn-copy ${isTurn && currentTurnPlayer ? 'is-your-turn' : ''}`}>${turnActionNotice || (turnActionPending ? 'Enviando tu jugada a la sala…' : isTurn ? openingTile ? `Es tu turno: abre con doble ${openingTile.left}.` : playable.length ? 'Es tu turno.' : canDrawFromStock && game.stock.length ? 'No tienes jugada posible: roba una ficha del pozo.' : 'No tienes jugada posible: pasa el turno.' : html`Turno de ${currentTurnPlayer ? profileButton(currentTurnPlayer) : 'jugador'}`)}${game.passBonuses?.length ? ` · BONO DE PASE: ${passBonusDescription(game.passBonuses)}` : ''}</span></div>
          ${!solo && (turnQueue.length > 0 || !isSeated) && html`<div class="domino-active-waitlist">
            <div class="domino-turn-queue"><strong>PRÓXIMOS TURNOS · ${turnQueue.length}</strong><div>${turnQueue.length ? turnQueue.slice(0, 3).map((player, index) => html`<span key=${player.addr}>${index + 1}. ${profileButton(player, player.addr === me ? ' · tú' : '')}</span>`) : html`<span>Sin jugadores esperando</span>`}</div></div>
            ${!isSeated && html`<button type="button" class="domino-secondary domino-queue-request" disabled=${coolingDown && !queuedForTurn} onClick=${requestSeat}>${queuedForTurn ? 'CANCELAR TURNO' : coolingDown ? `ESPERA ${Math.ceil((cooldownUntil - now) / 60000)} MIN` : 'PEDIR TURNO'}</button>`}
          </div>`}
          <div class="domino-board-wrap" ref=${boardWrapRef} aria-label="Cadena de fichas de dominó">
            ${game.board.length ? html`<div class="domino-board" style=${{
              '--domino-board-columns': boardColumns,
              '--domino-board-rows': boardRows.length,
              '--domino-tile-width': `${boardLayout.cellWidth}px`,
              '--domino-tile-height': `${boardLayout.cellHeight}px`,
              '--domino-normal-height': `${Math.min(boardLayout.cellHeight, boardLayout.cellWidth * 2 / 3)}px`,
              '--domino-double-width': `${Math.min(boardLayout.cellWidth, boardLayout.cellHeight * 2 / 3)}px`,
              '--domino-double-height': `${boardLayout.cellHeight}px`,
              '--domino-turn-width': `${Math.min(boardLayout.cellWidth, boardLayout.cellHeight * 2 / 3)}px`,
              '--domino-turn-height': `${boardLayout.cellHeight}px`,
              '--domino-row-step': `${boardLayout.cellHeight}px`,
            }}>
              ${boardRows.map((row, rowIndex) => html`
                <div class=${`domino-board-row ${row.reversed ? 'is-reversed' : ''} ${row.afterTurn ? 'after-turn' : ''}`} style=${{ gridColumn: `${row.gridColumnStart} / span ${row.tiles.length}`, gridRow: `${rowIndex + 1}` }} key=${`row-${rowIndex}`}>
                  ${row.tiles.map(({ tile, index }) => {
                    const displayed = row.reversed ? { left: tile.right, right: tile.left } : tile;
                    const isTurnTile = row.afterTurn && index === row.tiles[row.tiles.length - 1]?.index;
                    const isDouble = tile.left === tile.right;
                    const isVerticalTurn = isTurnTile && isDouble;
                    const isVerticalTile = isDouble;
                    const turnSide = row.reversed ? 'is-turn-left' : 'is-turn-right';
                    return html`<span class=${`domino-board-slot ${isVerticalTurn ? `is-turn-slot ${turnSide}` : ''}`} key=${`${index}-${tile.left}-${tile.right}`}>
                      <${DominoTile} tile=${displayed} vertical=${isVerticalTile} className=${isVerticalTurn ? 'is-turn' : ''} />
                    </span>`;
                  })}
                </div>
              `)}
            </div>` : html`<span class="domino-board-empty">La mesa está lista. El primer jugador coloca una ficha.</span>`}
            ${game.board.length > 0 && html`<div class="domino-table-endpoints" aria-label=${`Extremos de la cadena: izquierdo ${game.leftEnd}, derecho ${game.rightEnd}`}>
              <span class="domino-end-indicator" aria-label=${`Extremo izquierdo: ${game.leftEnd}`} title=${`Extremo izquierdo: ${game.leftEnd}`}>${game.leftEnd}</span>
              <span class="domino-end-indicator" aria-label=${`Extremo derecho: ${game.rightEnd}`} title=${`Extremo derecho: ${game.rightEnd}`}>${game.rightEnd}</span>
            </div>`}
          </div>
          <div class="domino-hand-area">
            ${isMatchPlayer ? html`<div class="domino-hand">
              ${orderedHand.map((tile, index) => {
                const isRequiredOpening = !openingTile
                  || (game.openingPlayer === me && tileKey(tile) === tileKey(openingTile));
                const ends = isRequiredOpening ? dominoPlayableEnds(tile, game) : [];
                const side = ends[0];
                const openingDoubleOnly = game.board.length === 1
                  && game.openingTile?.left === game.openingTile?.right
                  && tileKey(game.board[0]) === tileKey(game.openingTile);
                const sameValueEnds = ends.length > 1 && game.leftEnd === game.rightEnd;
                const needsSideChoice = ends.length > 1 && !openingDoubleOnly && !sameValueEnds;
                const isPending = pendingPlacement && tileKey(pendingPlacement.tile) === tileKey(tile);
                return ends.length ? html`<button type="button" class=${`domino-play-option ${openingTile ? 'is-opening-double' : ''} ${isPending ? 'is-placement-pending' : ''} ${!isTurn || turnActionPending ? 'is-waiting' : ''}`} disabled=${!isTurn || !!turnActionPending} aria-label=${`Jugar ficha ${tile.left} y ${tile.right}${openingTile ? ` · apertura obligatoria con doble ${openingTile.left}` : needsSideChoice ? ' · elige el extremo de la mesa' : !isTurn ? ' · desactivada hasta tu turno' : ''}`} title=${openingTile ? `Apertura obligatoria: doble ${openingTile.left}` : needsSideChoice ? 'Esta ficha puede ir en ambos extremos; toca para elegir.' : !isTurn ? 'Desactivada: espera a que vuelva tu turno.' : 'Jugar esta ficha'} onClick=${() => {
                  if (needsSideChoice) {
                    if (isPending) setPendingPlacement(null);
                    else setPendingPlacement({ tile: { left: tile.left, right: tile.right }, ends });
                  } else {
                    setPendingPlacement(null);
                    emit('dominoPlay', { tile, side });
                  }
                }} key=${`${index}-${tile.left}-${tile.right}`}><${DominoTile} tile=${tile} vertical=${true} /></button>` : html`<span class="domino-hand-tile" key=${`${tile.left}-${tile.right}`}><${DominoTile} tile=${tile} vertical=${true} /></span>`;
              })}
            </div>` : html`<span class="domino-status">Las fichas de los demás jugadores están ocultas.</span>`}
          </div>
          ${isTurn && html`<div class="domino-actions domino-play-actions">
            ${pendingPlacement && pendingPlacement.ends.length > 1 && html`<div class="domino-placement-choice" role="group" aria-label="Elegir extremo para colocar la ficha">
              <strong>¿En qué extremo quieres colocar la ficha ${pendingPlacement.tile.left}–${pendingPlacement.tile.right}?</strong>
              <button type="button" class="domino-placement-side" disabled=${!!turnActionPending} onClick=${() => { const placement = pendingPlacement; setPendingPlacement(null); emit('dominoPlay', { tile: placement.tile, side: 'left' }); }}>EXTREMO IZQUIERDO · ${game.leftEnd}</button>
              <button type="button" class="domino-placement-side" disabled=${!!turnActionPending} onClick=${() => { const placement = pendingPlacement; setPendingPlacement(null); emit('dominoPlay', { tile: placement.tile, side: 'right' }); }}>EXTREMO DERECHO · ${game.rightEnd}</button>
            </div>`}
            ${!pendingPlacement && !playable.length && canDrawFromStock && game.stock.length > 0 && html`<button type="button" class="domino-primary" disabled=${!!turnActionPending} onClick=${() => emit('dominoDraw')}>${turnActionPending?.type === 'dominoDraw' ? 'ROBANDO…' : `ROBAR 1 FICHA · ${game.stock.length} EN EL POZO`}</button>`}
            ${!pendingPlacement && !playable.length && (!canDrawFromStock || game.stock.length === 0) && html`<button type="button" class="domino-secondary" disabled=${!!turnActionPending} onClick=${() => emit('dominoPass')}>${turnActionPending?.type === 'dominoPass' ? 'PASANDO…' : 'PASAR TURNO'}</button>`}
          </div>`}
          ${isTurn && game.stock.length > 0 && !canDrawFromStock && !playable.length && html`<div class="domino-status domino-draw-rule" role="status">No tienes fichas jugables. En partidas de cuatro no se roba del pozo: pasa el turno.</div>`}
          ${isTurn && !game.stock.length && !playable.length && html`<div class="domino-status domino-draw-rule" role="status">No tienes fichas jugables y el pozo está vacío: pasa el turno.</div>`}
        ` : html`
          <div class="domino-result-compact domino-round-result" role="status" aria-live="polite">
            <strong class="domino-result-title">${game.roundResult?.reason === 'domino' ? `¡${roundWinnerNames} ${roundWinnerPlayers.length > 1 ? 'dominaron' : 'dominó'}!` : game.roundResult?.reason === 'capicua' ? `¡${roundWinnerNames} ${roundWinnerPlayers.length > 1 ? 'cerraron' : 'cerró'} con capicúa!` : game.roundResult?.reason === 'blocked' ? `¡${roundWinnerNames} ganó${roundWinnerPlayers.length > 1 ? 'aron' : ''} por tranque!` : game.roundResult?.reason === 'resign' ? `¡${roundWinnerNames} ganó por abandono!` : 'TRANQUE · EMPATE'}</strong>
            ${game.roundResult?.winningTile && html`<div class="domino-winning-tile"><${DominoTile} tile=${game.roundResult.winningTile} vertical=${true} /></div>`}
            <span class="domino-result-points">${Math.max(0, Number(game.roundResult?.unplayedPoints) || 0)} puntos obtenidos</span>
          </div>
        `}
      </div>
    `}
  </section>`;
}
