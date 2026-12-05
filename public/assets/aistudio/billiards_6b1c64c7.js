import { h, useEffect, useReducer, useRef, useState } from './preact.js';
import htm from './htm.js';

const html = htm.bind(h);
export const BILLIARDS_ROOM_ID = 'billiards-sala-global';
export const BILLIARDS_ROOM_IDS = Array.from({ length: 5 }, (_, index) => index === 0 ? BILLIARDS_ROOM_ID : `${BILLIARDS_ROOM_ID}-${index + 1}`);
export const BILLIARDS_COOLDOWN_MS = 15 * 60 * 1000;
const BILLIARDS_ROLL_REVEAL_MS = 3_500;
const BOT_ADDR = 'billiards-maquina-local';
const SOLO_BILLIARDS_STORAGE_KEY = 'trivia-solo-billiards-v1';
// Kitchen is the left end of the table, behind the head string at x=25.
const CUE = { x: 14, y: 25 };
const POCKETS = [
  { x: 3, y: 3, label: 'superior izquierda' },
  { x: 50, y: 2.5, label: 'superior central' },
  { x: 97, y: 3, label: 'superior derecha' },
  { x: 3, y: 47, label: 'inferior izquierda' },
  { x: 50, y: 47.5, label: 'inferior central' },
  { x: 97, y: 47, label: 'inferior derecha' },
];
const COLOR_OPTIONS = [
  { color: 'red', label: 'Rojo', group: 'a', hex: '#ff1744' },
  { color: 'blue', label: 'Azul', group: 'a', hex: '#2979ff' },
  { color: 'yellow', label: 'Amarillo', group: 'b', hex: '#ffea00' },
  { color: 'green', label: 'Verde', group: 'b', hex: '#00e676' },
];
const BALL_LAYOUT = [
  { id: 'a1', group: 'a', x: 72, y: 25 },
  { id: 'b1', group: 'b', x: 76, y: 23 }, { id: 'a2', group: 'a', x: 76, y: 27 },
  { id: 'a3', group: 'a', x: 80, y: 21 }, { id: 'black', group: 'black', x: 80, y: 25 }, { id: 'b2', group: 'b', x: 80, y: 29 },
  { id: 'b3', group: 'b', x: 84, y: 19 }, { id: 'a4', group: 'a', x: 84, y: 23 }, { id: 'b4', group: 'b', x: 84, y: 27 }, { id: 'a5', group: 'a', x: 84, y: 31 },
  { id: 'a6', group: 'a', x: 88, y: 17 }, { id: 'b5', group: 'b', x: 88, y: 21 }, { id: 'b6', group: 'b', x: 88, y: 25 }, { id: 'a7', group: 'a', x: 88, y: 29 }, { id: 'b7', group: 'b', x: 88, y: 33 },
];

export const BILLIARDS_INITIAL_STATE = {
  roomId: BILLIARDS_ROOM_ID,
  phase: 'lobby',
  players: [],
  turnQueue: [],
  matchPlayers: [],
  matchId: '',
  rolls: {},
  rollTie: false,
  rollRevealEndsAt: 0,
  startingPlayer: '',
  turn: '',
  turnNumber: 0,
  balls: BALL_LAYOUT.map((ball) => ({ ...ball })),
  cueBall: { ...CUE },
  cueBallInHand: false,
  scores: {},

  cooldowns: {},
  lastWinner: '',
  winnerStreak: 0,
  winner: null,
  lastShot: null,
};

function readSoloBilliardsState(addr) {
  try {
    const saved = JSON.parse(window.localStorage.getItem(`${SOLO_BILLIARDS_STORAGE_KEY}:${encodeURIComponent(String(addr || 'guest'))}`) || 'null');
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return { ...BILLIARDS_INITIAL_STATE };
    return { ...BILLIARDS_INITIAL_STATE, ...saved, roomId: BILLIARDS_ROOM_ID };
  } catch { return { ...BILLIARDS_INITIAL_STATE }; }
}

function normalizeAngle(angle) {
  let value = angle;
  while (value > Math.PI) value -= Math.PI * 2;
  while (value < -Math.PI) value += Math.PI * 2;
  return value;
}

function distance(a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function cuePlacementError(point, balls = []) {
  const x = Number(point?.x);
  const y = Number(point?.y);
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 5 || x > 95 || y < 5 || y > 45) return 'outside';
  if (POCKETS.some((pocket) => distance(point, pocket) <= 5)) return 'pocket';
  if ((Array.isArray(balls) ? balls : []).some((ball) => distance(point, ball) < 4.25)) return 'occupied';
  return '';
}

export function billiardsShotPlan(ball, pocketIndex, cue = CUE) {
  if (!ball || !Number.isInteger(pocketIndex) || !POCKETS[pocketIndex]) return null;
  const pocket = POCKETS[pocketIndex];
  const pocketAngle = Math.atan2(pocket.y - ball.y, pocket.x - ball.x);
  // Aim at the ghost-ball contact point behind the object ball so the impact
  // sends it toward the selected pocket.
  const contact = {
    x: ball.x - Math.cos(pocketAngle) * 4.1,
    y: ball.y - Math.sin(pocketAngle) * 4.1,
  };
  const angle = Math.atan2(contact.y - cue.y, contact.x - cue.x);
  const requiredPower = clamp(Math.round((distance(cue, contact) + distance(ball, pocket)) * 0.72), 25, 98);
  return { angle, power: requiredPower, pocket, contact };
}

function sampleTrajectory(points, progress) {
  if (!Array.isArray(points) || !points.length) return { ...CUE };
  if (points.length === 1) return points[0];
  const position = clamp(progress, 0, 1) * (points.length - 1);
  const index = Math.min(points.length - 2, Math.floor(position));
  const amount = position - index;
  const from = points[index];
  const to = points[index + 1];
  return { x: from.x + (to.x - from.x) * amount, y: from.y + (to.y - from.y) * amount };
}

// Deterministic table physics: every peer replays the same shot payload and
// computes the same ball paths and final positions.
function simulateBilliardsShot(state, angle, power) {
  const objects = (state.balls || []).map((ball) => ({
    ...ball, vx: 0, vy: 0, pocketed: false, pocketIndex: -1,
  }));
  const cueStart = state.cueBall || CUE;
  const cue = {
    id: 'cue', group: 'cue', x: cueStart.x, y: cueStart.y,
    vx: Math.cos(angle) * Number(power) * 0.11,
    vy: Math.sin(angle) * Number(power) * 0.11,
    pocketed: false, pocketIndex: -1,
  };
  const moving = [cue, ...objects];
  const cueContactGroups = new Set();
  const paths = new Map(moving.map((ball) => [ball.id, [{ x: ball.x, y: ball.y }]]));
  const substepFriction = Math.pow(0.993, 0.25);
  const ballRadius = 2.05;
  const captureRadius = 3.65;
  const maxFrames = 1200;

  for (let frame = 1; frame <= maxFrames; frame++) {
    for (let substep = 0; substep < 4; substep++) {
      moving.forEach((ball) => {
        if (ball.pocketed) return;
        ball.x += ball.vx * 0.25;
        ball.y += ball.vy * 0.25;

        {
          const pocketIndex = POCKETS.findIndex((pocket) => distance(ball, pocket) <= captureRadius);
          if (pocketIndex >= 0) {
            ball.pocketed = true;
            ball.pocketIndex = pocketIndex;
            ball.x = POCKETS[pocketIndex].x;
            ball.y = POCKETS[pocketIndex].y;
            ball.vx = 0;
            ball.vy = 0;
            return;
          }
        }

        if (ball.x < 5) { ball.x = 5; ball.vx = Math.abs(ball.vx) * 0.78; }
        else if (ball.x > 95) { ball.x = 95; ball.vx = -Math.abs(ball.vx) * 0.78; }
        if (ball.y < 5) { ball.y = 5; ball.vy = Math.abs(ball.vy) * 0.78; }
        else if (ball.y > 45) { ball.y = 45; ball.vy = -Math.abs(ball.vy) * 0.78; }
      });

      for (let firstIndex = 0; firstIndex < moving.length; firstIndex++) {
        const first = moving[firstIndex];
        if (first.pocketed) continue;
        for (let secondIndex = firstIndex + 1; secondIndex < moving.length; secondIndex++) {
          const second = moving[secondIndex];
          if (second.pocketed) continue;
          let dx = second.x - first.x;
          let dy = second.y - first.y;
          let gap = Math.hypot(dx, dy);
          const diameter = ballRadius * 2;
          if (gap >= diameter) continue;
          if (first.id === 'cue' || second.id === 'cue') {
            cueContactGroups.add(first.id === 'cue' ? second.group : first.group);
          }
          if (gap < 0.0001) { dx = 0.001; dy = 0; gap = 0.001; }
          const nx = dx / gap;
          const ny = dy / gap;
          const overlap = diameter - gap;
          first.x -= nx * overlap * 0.5;
          first.y -= ny * overlap * 0.5;
          second.x += nx * overlap * 0.5;
          second.y += ny * overlap * 0.5;
          const relativeSpeed = (second.vx - first.vx) * nx + (second.vy - first.vy) * ny;
          if (relativeSpeed < 0) {
            const impulse = -relativeSpeed * 0.9;
            first.vx -= impulse * nx;
            first.vy -= impulse * ny;
            second.vx += impulse * nx;
            second.vy += impulse * ny;
          }
        }
      }

      moving.forEach((ball) => {
        if (ball.pocketed) return;
        ball.vx *= substepFriction;
        ball.vy *= substepFriction;
        if (Math.hypot(ball.vx, ball.vy) < 0.004) { ball.vx = 0; ball.vy = 0; }
      });
    }

    if (frame % 4 === 0 || frame === maxFrames) {
      moving.forEach((ball) => paths.get(ball.id).push({ x: ball.x, y: ball.y }));
    }
    if (frame > 8 && moving.every((ball) => ball.pocketed || Math.hypot(ball.vx, ball.vy) < 0.008)) break;
  }

  moving.forEach((ball) => {
    const points = paths.get(ball.id);
    const last = points[points.length - 1];
    if (!last || Math.abs(last.x - ball.x) > 0.001 || Math.abs(last.y - ball.y) > 0.001) {
      points.push({ x: ball.x, y: ball.y });
    }
  });
  const trajectories = moving.map((ball) => ({
    id: ball.id,
    group: ball.group,
    points: paths.get(ball.id),
    pocketed: ball.pocketed,
    pocketIndex: ball.pocketIndex,
  }));
  const pocketed = objects.filter((ball) => ball.pocketed)
    .map((ball) => ({ id: ball.id, group: ball.group, pocketIndex: ball.pocketIndex }));
  return {
    balls: objects.filter((ball) => !ball.pocketed)
      .map(({ vx, vy, pocketed: _pocketed, pocketIndex: _pocketIndex, ...ball }) => ball),
    cueBall: cue.pocketed ? { ...CUE } : { x: cue.x, y: cue.y },
    cuePocketed: cue.pocketed,
    cueContactGroups: [...cueContactGroups],
    pocketed,
    flight: { cue: trajectories[0], balls: trajectories.slice(1), pocketed, duration: 3_600 },
  };
}

function playerForGroup(players, group) {
  return (players || []).find((player) => player.group === group);
}

function admitBilliardsWaitlist(state) {
  if (state.phase !== 'lobby' || !Array.isArray(state.turnQueue) || !state.turnQueue.length
    || (state.players || []).length >= 2) return state;
  const players = [...(state.players || [])];
  const turnQueue = [];
  for (const queued of state.turnQueue) {
    if (!queued?.addr || players.some((player) => player.addr === queued.addr)) continue;
    if (players.length < 2) players.push({ addr: queued.addr, name: String(queued.name || 'Jugador').slice(0, 40), color: '', group: '' });
    else turnQueue.push(queued);
  }
  return { ...state, players, turnQueue };
}

function finishBilliards(state, winnerAddr, reason, timestamp) {
  const winner = (state.matchPlayers || []).find((player) => player.addr === winnerAddr)
    || (state.players || []).find((player) => player.addr === winnerAddr);
  if (!winner) return state;

  const scores = { ...(state.scores || {}) };
  const points = reason === 'victoria por abandono' ? 50 : 100;
  scores[winnerAddr] = {
    name: winner.name,
    points: (Number(scores[winnerAddr]?.points) || 0) + points,
  };

  const streak = state.lastWinner === winnerAddr ? (Number(state.winnerStreak) || 0) + 1 : 1;
  const cooldowns = { ...(state.cooldowns || {}) };
  let players = state.players || [];
  let nextLastWinner = winnerAddr;
  let nextStreak = streak;
  let cooldownUntil = 0;
  if (streak >= 3) {
    cooldownUntil = (Number(timestamp) || 0) + BILLIARDS_COOLDOWN_MS;
    cooldowns[winnerAddr] = Math.max(Number(cooldowns[winnerAddr]) || 0, cooldownUntil);
    players = players.filter((player) => player.addr !== winnerAddr);
    nextLastWinner = '';
    nextStreak = 0;
  }

  return {
    ...state,
    phase: 'complete',
    players,
    scores,
    cooldowns,
    lastWinner: nextLastWinner,
    winnerStreak: nextStreak,
    turn: '',
    winner: {
      addr: winnerAddr,
      name: winner.name,
      points,
      reason,
      streak,
      cooldownUntil,
      completedAt: Number(timestamp) || 0,
    },
  };
}

export function billiardsReducer(state, payload) {
  if (!payload) return state;
  if (payload.roomId && payload.roomId !== (state.roomId || BILLIARDS_ROOM_ID)) return state;
  if (payload.type === '__reset__') return BILLIARDS_INITIAL_STATE;
  if (payload.type === 'badgeCycleReset') {
    const cycle = String(payload.cycle || '');
    if (payload.verifiedBadgeCycleReset !== true || payload.resetScoreboards !== true
      || !cycle || (state.scoreResetCycle && String(state.scoreResetCycle) >= cycle)) return state;
    return { ...state, scores: {}, scoreResetCycle: cycle };
  }

  if (payload.type === 'billiardsQueueJoin') {
    const addr = String(payload._from || '');
    if (!addr || (state.players || []).some((player) => player.addr === addr)
      || (state.matchPlayers || []).some((player) => player.addr === addr)
      || (state.turnQueue || []).some((player) => player.addr === addr)
      || (Number(state.cooldowns?.[addr]) || 0) > Number(payload._ts || 0)) return state;
    const turnQueue = [...(state.turnQueue || []), {
      addr,
      name: String(payload.name || 'Jugador').trim().slice(0, 40) || 'Jugador',
    }];
    return admitBilliardsWaitlist({ ...state, turnQueue });
  }

  if (payload.type === 'billiardsQueueLeave') {
    if (!payload._from || !(state.turnQueue || []).some((player) => player.addr === payload._from)) return state;
    return { ...state, turnQueue: state.turnQueue.filter((player) => player.addr !== payload._from) };
  }

  // This local-only setup is used by the solo practice screen, never sent to the room.
  if (payload.type === 'billiardsSoloStart') {
    const addr = String(payload.addr || 'local-player');
    const name = String(payload.name || 'Jugador').trim().slice(0, 40) || 'Jugador';
    const machine = { addr: BOT_ADDR, name: 'Máquina', color: '', group: '' };
    return {
      ...BILLIARDS_INITIAL_STATE,
      phase: 'rolling',
      matchId: String(payload.matchId || 'solo-billiards'),
      players: [{ addr, name, color: '', group: '' }, machine],
      matchPlayers: [{ addr, name, color: '', group: '' }, machine],
      rolls: {},
      balls: BALL_LAYOUT.map((ball) => ({ ...ball })),
      cueBall: { ...CUE },
      cueBallInHand: false,
      scores: state.scores || {},

      cooldowns: {},
      lastWinner: '',
      winnerStreak: 0,
    };
  }

  if (payload.type === 'billiardsJoin') {
    if (state.phase !== 'lobby' || !payload._from) return state;
    if ((Number(state.cooldowns?.[payload._from]) || 0) > Number(payload._ts || 0)) return state;
    const players = state.players || [];
    const current = players.find((player) => player.addr === payload._from);
    if (!current && players.length >= 2) return state;
    const name = String(payload.name || 'Jugador').trim().slice(0, 40) || 'Jugador';
    const nextPlayers = current
      ? (current.name === name ? players : players.map((player) => player.addr === payload._from ? { ...player, name } : player))
      : [...players, { addr: payload._from, name, color: '', group: '' }];
    const cooldowns = { ...(state.cooldowns || {}) };
    if (payload._from in cooldowns && cooldowns[payload._from] <= Number(payload._ts || 0)) delete cooldowns[payload._from];
    if (nextPlayers === players && cooldowns === state.cooldowns) return state;
    return { ...state, players: nextPlayers, cooldowns };
  }

  if (payload.type === 'billiardsLeave') {
    if (state.phase !== 'lobby' || !payload._from || !(state.players || []).some((player) => player.addr === payload._from)) return state;
    return admitBilliardsWaitlist({ ...state, players: state.players.filter((player) => player.addr !== payload._from) });
  }

  if (payload.type === 'billiardsColor') {
    if (state.phase !== 'choosingColor' || !payload._from || !state.startingPlayer) return state;
    const option = COLOR_OPTIONS.find((item) => item.color === payload.color);
    const matchPlayers = Array.isArray(state.matchPlayers) ? state.matchPlayers : [];
    const firstPicker = matchPlayers.find((player) => player.addr === state.startingPlayer && !player.color);
    const nextPicker = firstPicker || matchPlayers.find((player) => player.addr !== state.startingPlayer && !player.color);
    if (!option || !nextPicker || nextPicker.addr !== payload._from) return state;
    if (matchPlayers.some((player) => player.addr !== payload._from && player.color === option.color)) return state;
    const group = payload._from === state.startingPlayer ? 'a' : 'b';
    const nextMatchPlayers = matchPlayers.map((player) => player.addr === payload._from
      ? { ...player, color: option.color, group }
      : player);
    const allChosen = nextMatchPlayers.length === 2
      && nextMatchPlayers.every((player) => COLOR_OPTIONS.some((color) => color.color === player.color))
      && nextMatchPlayers[0].color !== nextMatchPlayers[1].color;
    const players = (state.players || []).map((player) => {
      const chosen = nextMatchPlayers.find((matchPlayer) => matchPlayer.addr === player.addr);
      return chosen ? { ...player, color: chosen.color, group: chosen.group } : player;
    });
    return {
      ...state,
      players,
      matchPlayers: nextMatchPlayers,
      phase: allChosen ? 'playing' : 'choosingColor',
      turn: allChosen ? state.startingPlayer : nextMatchPlayers.find((player) => player.addr !== payload._from && !player.color)?.addr || state.startingPlayer,
      turnNumber: allChosen ? 0 : state.turnNumber,
      balls: allChosen ? BALL_LAYOUT.map((ball) => ({ ...ball })) : state.balls,
      cueBall: allChosen ? { ...CUE } : state.cueBall,
      cueBallInHand: allChosen ? false : state.cueBallInHand,
      winner: allChosen ? null : state.winner,
      lastShot: allChosen ? null : state.lastShot,
    };
  }

  if (payload.type === 'billiardsStart') {
    const players = state.players || [];
    if (state.phase !== 'lobby' || !payload._from || !players.some((player) => player.addr === payload._from)
      || players.length !== 2 || players[0].addr === players[1].addr || !payload.matchId) return state;
    const matchPlayers = players.map((player) => ({ ...player, color: '', group: '' }));
    return {
      ...state,
      phase: 'rolling',
      matchId: String(payload.matchId),
      players: matchPlayers,
      matchPlayers,
      rolls: {},
      rollTie: false,
      startingPlayer: '',
      turn: '',
      turnNumber: 0,
      balls: BALL_LAYOUT.map((ball) => ({ ...ball })),
      cueBall: { ...CUE },
      cueBallInHand: false,
      winner: null,
      lastShot: null,
    };
  }

  if (payload.type === 'billiardsRoll') {
    const addr = String(payload._from || '');
    const value = Number(payload.value);
    const members = state.matchPlayers || [];
    if (!['rolling', 'reroll'].includes(state.phase) || payload.matchId !== state.matchId
      || !members.some((player) => player.addr === addr) || !Number.isInteger(value) || value < 1 || value > 6
      || Number.isInteger(state.rolls?.[addr])) return state;
    const rolls = { ...(state.rolls || {}), [addr]: value };
    if (!members.every((player) => Number.isInteger(rolls[player.addr]))) return { ...state, rolls };
    const first = members[0];
    const second = members[1];
    return {
      ...state,
      phase: 'rollReveal',
      rolls,
      rollTie: rolls[first.addr] === rolls[second.addr],
      rollRevealEndsAt: (Number(payload._ts) || 0) + BILLIARDS_ROLL_REVEAL_MS,
      turn: '',
      turnNumber: 0,
    };
  }

  if (payload.type === 'billiardsRollContinue') {
    const addr = String(payload._from || '');
    const members = state.matchPlayers || [];
    if (state.phase !== 'rollReveal' || payload.matchId !== state.matchId
      || !members.some((player) => player.addr === addr)
      || !Number(state.rollRevealEndsAt) || Number(payload._ts) < Number(state.rollRevealEndsAt)) return state;
    if (state.rollTie) {
      return { ...state, phase: 'reroll', rolls: {}, rollRevealEndsAt: 0, startingPlayer: '', turn: '' };
    }
    const first = members[0];
    const second = members[1];
    if (!Number.isInteger(state.rolls?.[first?.addr]) || !Number.isInteger(state.rolls?.[second?.addr])) return state;
    const startingPlayer = state.rolls[first.addr] > state.rolls[second.addr] ? first.addr : second.addr;
    return {
      ...state,
      phase: 'choosingColor',
      startingPlayer,
      rollRevealEndsAt: 0,
      turn: startingPlayer,
      turnNumber: 0,
    };
  }

  if (payload.type === 'billiardsPlaceCue') {
    const addr = String(payload._from || '');
    const x = Number(payload.x);
    const y = Number(payload.y);
    if (state.phase !== 'playing' || !state.cueBallInHand || state.turn !== addr
      || cuePlacementError({ x, y }, state.balls)) return state;
    return { ...state, cueBall: { x, y }, cueBallInHand: false };
  }

  if (payload.type === 'billiardsShot') {
    const addr = String(payload._from || '');
    if (state.phase !== 'playing' || payload.matchId !== state.matchId || state.turn !== addr) return state;
    const shooter = (state.matchPlayers || []).find((player) => player.addr === addr);
    const ball = (state.balls || []).find((item) => item.id === payload.targetId);
    const ownBallsBeforeShot = shooter
      ? (state.balls || []).filter((item) => item.group === shooter.group).length
      : 0;
    const canTargetBlack = ball?.group === 'black' && ownBallsBeforeShot === 0;
    const pocketIndex = Number(payload.pocketIndex);
    const pocket = POCKETS[pocketIndex];
    const plan = billiardsShotPlan(ball, pocketIndex, state.cueBall || CUE);
    const angle = Number(payload.aimAngle);
    const power = Number(payload.power);
    if (!shooter || !ball || (ball.group !== shooter.group && !canTargetBlack) || !pocket || !plan
      || !Number.isFinite(angle) || !Number.isFinite(power) || power < 0 || power > 100) return state;

    const turnNumber = (Number(state.turnNumber) || 0) + 1;
    const shotId = `${addr}:${Number(payload._ts) || 0}:${turnNumber}`;
    const simulation = simulateBilliardsShot(state, angle, power);
    const ownPocketed = simulation.pocketed.some((item) => item.group === shooter.group);
    const blackPocketed = simulation.pocketed.some((item) => item.group === 'black');
    const remaining = simulation.balls.filter((item) => item.group === shooter.group).length;
    const opponent = state.matchPlayers.find((player) => player.addr !== addr);
    // Any contact with the opponent's group is a foul: the shooter loses the
    // turn even if one of their own balls was pocketed, and the opponent gets ball-in-hand.
    const opponentBallTouched = !!opponent?.group && simulation.cueContactGroups?.includes(opponent.group);
    const keepsTurn = ownPocketed && !opponentBallTouched;
    const landing = simulation.pocketed.map((item) => `${item.id} → ${POCKETS[item.pocketIndex]?.label || 'tronera'}`).join(' · ');
    const shotSummary = simulation.cuePocketed
      ? `La blanca cayó en una tronera y volvió a la mesa. ${landing || 'No se embocó ninguna bola.'}`
      : landing || 'No se embocó ninguna bola.';
    const text = blackPocketed && ownBallsBeforeShot > 0
      ? `Falta: la bola negra entró antes de que ${shooter.name} metiera todas sus bolas. ${opponent?.name || 'El rival'} gana la partida. ${shotSummary}`
      : opponentBallTouched
        ? `Falta: la blanca tocó una bola contraria. El turno pasa a ${opponent.name}, que puede colocar la blanca en la mesa. ${shotSummary}`
        : keepsTurn ? shotSummary : `${shotSummary}${landing ? ' El turno pasa al rival.' : ' El turno pasa al rival.'}`;
    const lastShot = {
      id: shotId, by: addr, name: shooter.name, targetId: ball.id,
      group: ball.group, pocket: pocket.label, success: ownPocketed,
      flight: simulation.flight, text,
    };
    const next = {
      ...state,
      balls: simulation.balls,
      cueBall: simulation.cueBall,
      turn: keepsTurn ? addr : (opponent?.addr || ''),
      turnNumber,
      cueBallInHand: opponentBallTouched,
      lastShot,
    };
    if (blackPocketed) {
      if (ownBallsBeforeShot === 0) return finishBilliards(next, addr, 'bola negra embocada', payload._ts);
      if (opponent?.addr) return finishBilliards(next, opponent.addr, 'bola negra antes de limpiar todas las bolas', payload._ts);
    }
    return next;
  }

  if (payload.type === 'billiardsResign' || payload.type === 'billiardsAbandon') {
    if (!['rolling', 'reroll', 'rollReveal', 'choosingColor', 'playing'].includes(state.phase) || payload.matchId !== state.matchId
      || !(state.matchPlayers || []).some((player) => player.addr === payload._from)) return state;
    const opponent = (state.matchPlayers || []).find((player) => player.addr !== payload._from);
    if (!opponent) return state;
    return finishBilliards({ ...state, lastShot: { by: payload._from, success: false, text: 'Un jugador abandonó la partida.' } }, opponent.addr, 'victoria por abandono', payload._ts);
  }

  if (payload.type === 'billiardsCancel') {
    if (!['rolling', 'reroll', 'rollReveal', 'choosingColor', 'playing'].includes(state.phase)
      || payload.matchId !== state.matchId
      || !(state.matchPlayers || []).some((player) => player.addr === payload._from)) return state;
    return {
      ...state,
      phase: 'lobby',
      players: (state.players || []).map((player) => ({ ...player, color: '', group: '' })),
      matchPlayers: [],
      matchId: '',
      rolls: {},
      rollTie: false,
      rollRevealEndsAt: 0,
      startingPlayer: '',
      turn: '',
      turnNumber: 0,
      balls: BALL_LAYOUT.map((ball) => ({ ...ball })),
      cueBall: { ...CUE },
      cueBallInHand: false,
      winner: null,
      lastShot: null,
    };
  }

  if (payload.type === 'billiardsReturnLobby') {
    if (state.phase !== 'complete' || !(state.matchPlayers || []).some((player) => player.addr === payload._from)
      || (payload.matchId && payload.matchId !== state.matchId)) return state;
    return admitBilliardsWaitlist({
      ...state,
      phase: 'lobby',
      players: (state.players || []).map((player) => ({ ...player, color: '', group: '' })),
      matchPlayers: [],
      matchId: '',
      rolls: {},
      rollTie: false,
      rollRevealEndsAt: 0,
      startingPlayer: '',
      turn: '',
      turnNumber: 0,
      balls: BALL_LAYOUT.map((ball) => ({ ...ball })),
      cueBall: { ...CUE },
      cueBallInHand: false,
      winner: null,
      lastShot: null,
    });
  }

  return state;
}

function optionForColor(color) {
  return COLOR_OPTIONS.find((option) => option.color === color) || COLOR_OPTIONS[0];
}

function playerColor(players, group) {
  const player = playerForGroup(players, group);
  return optionForColor(player?.color).hex;
}

function makeId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

function formatWait(milliseconds) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function BilliardsTable({ game, balls, cueBall, canAct, canPlaceCue = false, onPlaceCue, selfGroup, targetId, setTargetId,
  selectedBall, pocketIndex, setPocketIndex, plan, guideEnd, shotInFlight, flightProgress, onAimPointer }) {
  const flight = shotInFlight ? game.lastShot?.flight : null;
  const cuePocket = flight?.cue?.pocketed ? POCKETS[flight.cue.pocketIndex] : null;
  const cuePocketPointIndex = cuePocket
    ? flight.cue.points.findIndex((point) => distance(point, cuePocket) <= 2.8)
    : -1;
  const cuePocketProgress = cuePocketPointIndex >= 0
    ? cuePocketPointIndex / Math.max(1, flight.cue.points.length - 1)
    : 1;
  const cueOpacity = cuePocketPointIndex >= 0 && flightProgress > cuePocketProgress
    ? clamp(1 - (flightProgress - cuePocketProgress) / 0.14, 0, 1)
    : 1;
  const cueStick = canAct && plan ? (() => {
    const dx = guideEnd.x - cueBall.x;
    const dy = guideEnd.y - cueBall.y;
    const length = Math.hypot(dx, dy);
    if (length < 0.001) return null;
    const ux = dx / length;
    const uy = dy / length;
    return {
      x1: cueBall.x - ux * 12,
      y1: cueBall.y - uy * 12,
      x2: cueBall.x - ux * 2.7,
      y2: cueBall.y - uy * 2.7,
      buttX1: cueBall.x - ux * 12,
      buttY1: cueBall.y - uy * 12,
      buttX2: cueBall.x - ux * 10.2,
      buttY2: cueBall.y - uy * 10.2,
    };
  })() : null;
  return html`<div class="billiards-table-wrap">
    <svg class=${`billiards-table ${canPlaceCue ? 'is-cue-placement' : ''}`} viewBox="0 0 100 50" role="img" aria-label="Mesa de billar con bolas en movimiento y seis troneras"
      onPointerDown=${(event) => {
        if (canPlaceCue && onPlaceCue) {
          if (event.target.closest?.('.billiards-ball-group, .billiards-pocket')) return;
          onPlaceCue(event);
          return;
        }
        if (!canAct || !onAimPointer || event.target.closest?.('.billiards-ball-group.is-targetable, .billiards-pocket')) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        onAimPointer(event);
      }}
      onPointerMove=${(event) => {
        if (canAct && onAimPointer && event.currentTarget.hasPointerCapture?.(event.pointerId)) onAimPointer(event);
      }}
      onPointerUp=${(event) => {
        if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
          if (canAct && onAimPointer) onAimPointer(event);
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
      }}
      onPointerCancel=${(event) => {
        if (event.currentTarget.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
      }}>
      <rect class="billiards-outer-rail" x="0.5" y="0.5" width="99" height="49" rx="5" />
      <rect class="billiards-felt" x="3" y="3" width="94" height="44" rx="3" />
      <rect class="billiards-kitchen-area" x="5" y="5" width="20" height="40" />
      <line class="billiards-kitchen-line" x1="25" y1="5" x2="25" y2="45" />
      <text class="billiards-kitchen-label" x="9" y="10">COCINA</text>
      <path class="billiards-table-mark" d="M50 4V46 M82 4V46" />
      ${POCKETS.map((pocket, index) => html`<g key=${index}>
        <circle class=${`billiards-pocket ${pocketIndex === index ? 'is-selected' : ''}`} cx=${pocket.x} cy=${pocket.y} r="2.8" role="button" tabindex="0" aria-label=${`Elegir tronera ${pocket.label}`} onClick=${() => setPocketIndex(index)} onKeyDown=${(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setPocketIndex(index); } }} />
        ${pocketIndex === index && html`<circle class="billiards-pocket-ring" cx=${pocket.x} cy=${pocket.y} r="3.5" pointerEvents="none" />`}

      </g>`)}
      ${canAct && plan && html`
        <line class="billiards-aim-line" x1=${cueBall.x} y1=${cueBall.y} x2=${guideEnd.x} y2=${guideEnd.y} />
        <line class="billiards-pocket-line" x1=${selectedBall.x} y1=${selectedBall.y} x2=${plan.pocket.x} y2=${plan.pocket.y} />
        ${cueStick && html`<line class="billiards-cue-stick" x1=${cueStick.x1} y1=${cueStick.y1} x2=${cueStick.x2} y2=${cueStick.y2} />`}
        ${cueStick && html`<line class="billiards-cue-butt" x1=${cueStick.buttX1} y1=${cueStick.buttY1} x2=${cueStick.buttX2} y2=${cueStick.buttY2} />`}
      `}
      <circle class="billiards-ball billiards-cue-ball" cx=${cueBall.x} cy=${cueBall.y} r="2.15" opacity=${cueOpacity}><title>Bola blanca</title></circle>
      ${balls.map((ball) => {
        const ownBallsLeft = (balls || []).filter((item) => item.group === selfGroup).length;
        const ownTarget = canAct && (ball.group === selfGroup || (ball.group === 'black' && ownBallsLeft === 0));
        const color = ball.group === 'black' ? '#151922' : playerColor(game.matchPlayers, ball.group);
        return html`<g class=${`billiards-ball-group ${ownTarget ? 'is-targetable' : ''} ${targetId === ball.id && ownTarget ? 'is-target' : ''}`} key=${ball.id} role=${ownTarget ? 'button' : undefined} tabindex=${ownTarget ? 0 : undefined} aria-label=${ownTarget ? (ball.group === 'black' ? 'Apuntar a la bola negra para ganar' : `Apuntar a bola ${ball.id}`) : undefined} onClick=${ownTarget ? () => setTargetId(ball.id) : undefined} onKeyDown=${ownTarget ? (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setTargetId(ball.id); } } : undefined}>
          <circle class="billiards-ball-shadow" cx=${ball.x + .3} cy=${ball.y + .45} r="2.35" opacity=${ball.opacity ?? 1} />
          <circle class=${`billiards-ball ${ball.group === 'black' ? 'is-black' : ''}`}  cx=${ball.x} cy=${ball.y} r="2.05" fill=${color} opacity=${ball.opacity ?? 1}><title>Bola ${ball.id}</title></circle>
          ${ball.group !== 'black' && html`<circle class="billiards-ball-shine" cx=${ball.x - .55} cy=${ball.y - .65} r=".48" opacity=${ball.opacity ?? 1} />`}
          ${targetId === ball.id && ownTarget && html`<circle class="billiards-target-ring" cx=${ball.x} cy=${ball.y} r="2.8" />`}
        </g>`;
      })}
    </svg>
  </div>`;
}

export function BilliardsRoom({ state, addr, name, solo = false, spectator = false, roomId = BILLIARDS_ROOM_ID, roomPlayers = [], globalLeaders = [], nameStyleFor = () => ({}), onOpenProfile = () => {}, onAction }) {
  const [localGame, dispatchLocal] = useReducer(billiardsReducer, addr, readSoloBilliardsState);
  const [targetId, setTargetId] = useState('');
  const [pocketIndex, setPocketIndex] = useState(2);
  const [aimOffset, setAimOffset] = useState(0);
  const [power, setPower] = useState(60);
  const [cuePlacementNotice, setCuePlacementNotice] = useState('');
  const [now, setNow] = useState(Date.now());
  const [shotAnimation, setShotAnimation] = useState(null);
  const [resultDialogDismissed, setResultDialogDismissed] = useState(false);
  const [globalLeaderboardOpen, setGlobalLeaderboardOpen] = useState(false);
  const [roomListOpen, setRoomListOpen] = useState(false);
  const onActionRef = useRef(onAction);
  onActionRef.current = onAction;
  const game = solo ? localGame : (state || BILLIARDS_INITIAL_STATE);
  const me = String(addr || 'local-player');
  const profileButton = (player, suffix = '') => html`<button type="button" class="profile-link" style=${nameStyleFor(player.addr)} title=${`Ver perfil de ${player.name || 'Jugador'}`} onClick=${() => onOpenProfile(player.addr, player.name || 'Jugador')}>${player.name || 'Jugador'}${suffix}</button>`;
  useEffect(() => { setResultDialogDismissed(false); }, [game.phase, game.lastShot?.id]);
  const botPlayer = (game.matchPlayers || []).find((player) => player.addr === BOT_ADDR);
  const lastShotIdRef = useRef(game.lastShot?.id || '');
  const self = (game.players || []).find((player) => player.addr === me)
    || (game.matchPlayers || []).find((player) => player.addr === me);
  const isMatchPlayer = (game.matchPlayers || []).some((player) => player.addr === me);
  const isPlayer = (game.players || []).some((player) => player.addr === me);
  useEffect(() => setCuePlacementNotice(''), [game.phase, game.turn, game.cueBallInHand, me]);
  useEffect(() => {
    const completedAt = Number(game.winner?.completedAt) || 0;
    if (!solo || game.phase !== 'complete' || !game.matchId || !completedAt) return undefined;
    const matchId = game.matchId;
    const timer = window.setTimeout(() => {
      dispatchLocal({ type: 'billiardsReturnLobby', roomId: BILLIARDS_ROOM_ID, matchId, _from: me, _ts: Date.now() });
    }, Math.max(0, completedAt + 10_000 - Date.now()));
    return () => window.clearTimeout(timer);
  }, [solo, game.phase, game.matchId, game.winner?.completedAt, roomId, me]);
  const turnQueue = Array.isArray(game.turnQueue) ? game.turnQueue : [];
  const queuedForTurn = turnQueue.some((player) => player.addr === me);
  const canUsePlayerControls = !spectator || isPlayer || isMatchPlayer;
  const canPlaceCue = canUsePlayerControls && isMatchPlayer && game.phase === 'playing'
    && game.turn === me && game.cueBallInHand === true;
  const canAct = canUsePlayerControls && isMatchPlayer && game.phase === 'playing'
    && game.turn === me && !canPlaceCue;
  const ownBalls = canAct ? game.balls.filter((ball) => ball.group === self?.group) : [];
  const targetableBalls = ownBalls.length ? ownBalls : canAct ? game.balls.filter((ball) => ball.group === 'black') : [];
  const selectedBall = targetableBalls.find((ball) => ball.id === targetId) || targetableBalls[0] || null;
  const plan = selectedBall ? billiardsShotPlan(selectedBall, pocketIndex, game.cueBall || CUE) : null;
  const aimAngle = plan ? plan.angle + (Number(aimOffset) * Math.PI / 180) : 0;
  const inCooldown = (Number(game.cooldowns?.[me]) || 0) > now;
  const shotInFlight = shotAnimation?.id === game.lastShot?.id && !!game.lastShot?.flight;
  const resultAnimationPending = !!game.lastShot?.flight && lastShotIdRef.current !== game.lastShot.id;
  const flightProgress = shotInFlight ? shotAnimation.progress : 0;
  const shotFlight = shotInFlight ? game.lastShot.flight : null;
  const visualCue = shotInFlight && shotFlight?.cue
    ? sampleTrajectory(shotFlight.cue.points, flightProgress)
    : (game.cueBall || CUE);
  const visualBalls = shotInFlight && Array.isArray(shotFlight?.balls)
    ? shotFlight.balls.map((path) => {
      const pocket = path.pocketed ? POCKETS[path.pocketIndex] : null;
      const pocketPointIndex = pocket
        ? path.points.findIndex((point) => distance(point, pocket) <= 2.8)
        : -1;
      const pocketProgress = pocketPointIndex >= 0
        ? pocketPointIndex / Math.max(1, path.points.length - 1)
        : 1;
      const fade = path.pocketed && flightProgress > pocketProgress
        ? clamp(1 - (flightProgress - pocketProgress) / 0.14, 0, 1)
        : 1;
      return {
        id: path.id,
        group: path.group,
        ...sampleTrajectory(path.points, flightProgress),
        opacity: fade,
      };
    }).filter((ball) => ball.opacity > 0.01)
    : game.balls;

  useEffect(() => {
    const shot = game.lastShot;
    if (!shot?.id) {
      lastShotIdRef.current = '';
      setShotAnimation(null);
      return undefined;
    }
    if (lastShotIdRef.current === shot.id) return undefined;
    lastShotIdRef.current = shot.id;
    let frame = 0;
    let finishTimer = 0;
    const startedAt = performance.now();
    const tick = (timestamp) => {
      const progress = Math.min(1, (timestamp - startedAt) / (shot.flight.duration || 1_200));
      setShotAnimation({ id: shot.id, progress });
      if (progress < 1) frame = requestAnimationFrame(tick);
      else finishTimer = window.setTimeout(() => setShotAnimation(null), 120);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      if (finishTimer) window.clearTimeout(finishTimer);
    };
  }, [game.lastShot?.id]);

  useEffect(() => {
    if (!solo) return;
    const matchId = `solo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    dispatchLocal({ type: 'billiardsSoloStart', addr: me, name, matchId, _from: me, _ts: Date.now() });
  }, [solo, me, name]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (game.phase !== 'rollReveal' || !game.rollRevealEndsAt || !game.matchId) return undefined;
    const continueAfterReveal = () => {
      if (Date.now() < Number(game.rollRevealEndsAt)) return;
      act({ type: 'billiardsRollContinue', matchId: game.matchId });
    };
    const timer = window.setTimeout(continueAfterReveal, Math.max(0, Number(game.rollRevealEndsAt) - Date.now()));
    const retry = window.setInterval(continueAfterReveal, 1_300);
    return () => { window.clearTimeout(timer); window.clearInterval(retry); };
  }, [game.phase, game.matchId, game.rollRevealEndsAt, solo, roomId]);

  useEffect(() => {
    if (!solo || game.phase !== 'choosingColor' || !colorPickerPlayer
      || colorPickerPlayer.addr !== BOT_ADDR) return undefined;
    const occupied = new Set((game.matchPlayers || []).filter((player) => player.addr !== BOT_ADDR).map((player) => player.color).filter(Boolean));
    const preferred = game.startingPlayer === BOT_ADDR ? ['yellow', 'green', 'red', 'blue'] : ['red', 'blue', 'yellow', 'green'];
    const option = preferred.map((color) => COLOR_OPTIONS.find((entry) => entry.color === color)).find((entry) => entry && !occupied.has(entry.color));
    if (!option) return undefined;
    const timer = window.setTimeout(() => dispatchLocal({
      type: 'billiardsColor', roomId: BILLIARDS_ROOM_ID, color: option.color,
      _from: BOT_ADDR, _ts: Date.now(),
    }), 650);
    return () => window.clearTimeout(timer);
  }, [solo, game.phase, game.matchId, game.startingPlayer, game.matchPlayers]);

  useEffect(() => {
    if (!solo || !['rolling', 'reroll'].includes(game.phase) || !botPlayer
      || Number.isInteger(game.rolls?.[botPlayer.addr])) return undefined;
    const timer = window.setTimeout(() => dispatchLocal({
      type: 'billiardsRoll', matchId: game.matchId,
      value: Math.floor(Math.random() * 6) + 1,
      _from: botPlayer.addr, _ts: Date.now(),
    }), 650);
    return () => window.clearTimeout(timer);
  }, [solo, game.phase, game.matchId, game.rolls, botPlayer?.addr]);

  useEffect(() => {
    if (!solo || game.phase !== 'playing' || game.turn !== BOT_ADDR || !botPlayer) return undefined;
    const target = game.balls.find((ball) => ball.group === botPlayer.group)
      || game.balls.find((ball) => ball.group === 'black');
    if (!target) return undefined;
    const chosenPocket = (Number(game.turnNumber) + 2) % POCKETS.length;
    const shot = billiardsShotPlan(target, chosenPocket);
    if (!shot) return undefined;
    const misses = (Number(game.turnNumber) + 1) % 3 === 0;
    const timer = window.setTimeout(() => dispatchLocal({
      type: 'billiardsShot', matchId: game.matchId, targetId: target.id,
      pocketIndex: chosenPocket, aimAngle: shot.angle + (misses ? 0.2 : 0), power: shot.power,
      _from: BOT_ADDR, _ts: Date.now(),
    }), 6_000);
    return () => window.clearTimeout(timer);
  }, [solo, game.phase, game.matchId, game.turn, game.turnNumber, game.balls, botPlayer?.addr]);

  useEffect(() => {
    if (selectedBall && !ownBalls.some((ball) => ball.id === targetId)) setTargetId(selectedBall.id);
    if (plan) setPower(plan.power);
  }, [selectedBall?.id, pocketIndex, plan?.power]);

  function act(payload) {
    const action = { ...payload, roomId: solo ? BILLIARDS_ROOM_ID : roomId, matchId: payload.matchId || game.matchId };
    if (solo) dispatchLocal({ ...action, _from: me, _ts: Date.now() });
    else onActionRef.current?.(action);
  }

  function requestTurn() {
    if (isPlayer || isMatchPlayer || (inCooldown && !queuedForTurn)) return;
    act({ type: queuedForTurn ? 'billiardsQueueLeave' : 'billiardsQueueJoin', name });
  }

  function startMatch() {
    if (!canUsePlayerControls || !isPlayer || game.players.length !== 2) return;
    act({ type: 'billiardsStart', matchId: makeId() });
  }

  function chooseColor(color) {
    if (game.phase !== 'choosingColor' || !colorPickerPlayer || colorPickerPlayer.addr !== me
      || !COLOR_OPTIONS.some((option) => option.color === color)
      || (game.matchPlayers || []).some((player) => player.addr !== me && player.color === color)) return;
    act({ type: 'billiardsColor', color });
  }

  function rollDie() {
    if (!canUsePlayerControls || !isMatchPlayer || !['rolling', 'reroll'].includes(game.phase) || Number.isInteger(game.rolls?.[me])) return;
    act({ type: 'billiardsRoll', value: Math.floor(Math.random() * 6) + 1 });
  }

  function shoot() {
    if (!canAct || !selectedBall || !plan) return;
    act({ type: 'billiardsShot', targetId: selectedBall.id, pocketIndex, aimAngle, power });
    setAimOffset(0);
  }

  function handleShootPointerDown(event) {
    if (event.button !== 0 || !canAct || !selectedBall) return;
    // Send on the initial press so embedded mobile browsers don't require a
    // second tap after interpreting the first as focus/zoom.
    event.preventDefault();
    shoot();
  }

  function handleShootClick(event) {
    // Pointer presses already fired on pointerdown. Keep keyboard and assistive
    // technology activation available through click (detail === 0).
    if (event.detail !== 0) {
      event.preventDefault();
      return;
    }
    shoot();
  }

  const currentTurn = (game.matchPlayers || []).find((player) => player.addr === game.turn);
  const firstColorPicker = (game.matchPlayers || []).find((player) => player.addr === game.startingPlayer && !player.color);
  const colorPickerPlayer = firstColorPicker || (game.matchPlayers || []).find((player) => player.addr !== game.startingPlayer && !player.color);
  const canChooseColor = game.phase === 'choosingColor' && !!colorPickerPlayer
    && colorPickerPlayer.addr === me && isMatchPlayer && canUsePlayerControls;
  const rollRevealWinner = (game.matchPlayers || []).find((player) => (
    Number(game.rolls?.[player.addr]) > Math.max(...(game.matchPlayers || [])
      .filter((other) => other.addr !== player.addr)
      .map((other) => Number(game.rolls?.[other.addr]) || 0))
  ));
  const rollRevealSeconds = Math.max(0, Math.ceil((Number(game.rollRevealEndsAt) - now) / 1000));
  const solidsRemaining = game.balls.filter((ball) => ball.group === 'a').length;
  const stripesRemaining = game.balls.filter((ball) => ball.group === 'b').length;
  const cuePosition = game.cueBall || CUE;
  const guideLength = plan ? distance(cuePosition, selectedBall) + 5 : 0;
  const guideEnd = plan ? { x: cuePosition.x + Math.cos(aimAngle) * guideLength, y: cuePosition.y + Math.sin(aimAngle) * guideLength } : cuePosition;
  function tablePointFromPointer(event) {
    const svg = event.currentTarget;
    const matrix = svg.getScreenCTM?.();
    if (!matrix) return null;
    const point = svg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    return point.matrixTransform(matrix.inverse());
  }
  function placeCueFromPointer(event) {
    if (!canPlaceCue) return;
    const point = tablePointFromPointer(event);
    if (!point) return;
    const error = cuePlacementError(point, game.balls);
    if (error === 'outside') {
      setCuePlacementNotice('Ese punto queda fuera del área de juego. Toca dentro de la mesa.');
      return;
    }
    if (error === 'pocket') {
      setCuePlacementNotice('Ese punto está demasiado cerca de una tronera. Elige otro espacio libre.');
      return;
    }
    if (error === 'occupied') {
      setCuePlacementNotice('Ese espacio está ocupado por otra bola. Toca otro lugar libre.');
      return;
    }
    setCuePlacementNotice('');
    act({ type: 'billiardsPlaceCue', x: point.x, y: point.y });
  }
  function aimFromPointer(event) {
    if (!canAct || !plan) return;
    const tablePoint = tablePointFromPointer(event);
    if (!tablePoint) return;
    const dx = tablePoint.x - cuePosition.x;
    const dy = tablePoint.y - cuePosition.y;
    if (Math.hypot(dx, dy) < 1) return;
    const desiredAngle = Math.atan2(dy, dx);
    const offset = normalizeAngle(desiredAngle - plan.angle) * 180 / Math.PI;
    setAimOffset(clamp(Math.round(offset), -180, 180));
  }
  const roomMessage = spectator && !isPlayer && !isMatchPlayer
    ? 'Estás mirando como espectador. No ocupas uno de los dos puestos.'
    : isPlayer
      ? self?.color ? `Tu equipo: ${optionForColor(self.color).label}.` : 'Después de lanzar los dados, quien saque más elige primero uno de los cuatro colores.'
      : inCooldown
        ? `Podrás volver a sentarte en ${formatWait((Number(game.cooldowns?.[me]) || 0) - now)}.`
        : game.players.length >= 2 ? 'Los dos puestos están ocupados; puedes mirar la partida.' : 'Únete para jugar o quédate mirando la partida.';

  return html`<section class="question-card billiards-card" aria-live="polite">
    <header class="billiards-heading">
      <div class="billiards-room-roster">
        ${!solo && html`<button type="button" class="leaderboard-toggle billiards-room-toggle" aria-expanded=${roomListOpen} aria-controls="billiards-room-list" onClick=${() => setRoomListOpen((open) => !open)}>EN SALA · ${roomPlayers.length}</button>`}
        ${!solo && roomListOpen && html`<section class="leaderboard-popover billiards-room-popover" id="billiards-room-list" role="region" aria-label="Jugadores en la sala de Billar">
          <div class="score-heading"><span>JUGADORES EN SALA</span><span class="score-heading-icon">♟</span></div>
          <div class="score-list">${roomPlayers.length ? roomPlayers.map((player, index) => html`<div class="score-row room-player-row" key=${player.addr}><span class="rank-number">${index + 1}</span><span class="score-name">${profileButton(player, player.addr === me ? ' · tú' : '')}</span></div>`) : html`<div class="empty-score">Aún no hay participantes presentes en esta sala.</div>`}</div>
        </section>`}
      </div>
      <div class="billiards-heading-center">
        <div class="billiards-heading-copy">
          <span class="billiards-kicker">BILLAR · ${solo ? 'JUGADOR 1 VS MÁQUINA' : spectator && !isPlayer && !isMatchPlayer ? 'ESPECTADOR' : '2 JUGADORES'}</span>
          <strong>${game.phase === 'lobby' ? 'Mesa de billar' : game.phase === 'rolling' || game.phase === 'reroll' || game.phase === 'rollReveal' ? 'Tirada de dado' : game.phase === 'choosingColor' ? 'Elección de colores' : game.phase === 'complete' ? 'Partida terminada' : solo && currentTurn?.addr === BOT_ADDR ? 'Turno de la máquina' : `Turno de ${currentTurn?.name || 'jugador'}`}</strong>
        </div>
        ${!solo && !isPlayer && !isMatchPlayer && html`<button type="button" class="billiards-primary billiards-turn-button" disabled=${inCooldown && !queuedForTurn} onClick=${requestTurn}>${queuedForTurn ? 'CANCELAR TURNO' : inCooldown ? `ESPERA ${formatWait((Number(game.cooldowns?.[me]) || 0) - now)}` : 'PEDIR TURNO'}</button>`}
      </div>
      <div class="billiards-heading-actions">
        ${!solo && html`<div class="billiards-global-widget">
          <button type="button" class="billiards-global-toggle" aria-expanded=${globalLeaderboardOpen} aria-controls="billiards-global-leaderboard" onClick=${() => setGlobalLeaderboardOpen((open) => !open)}>TOP 10</button>
          ${globalLeaderboardOpen && html`<section class="leaderboard-popover billiards-global-popover" id="billiards-global-leaderboard" role="region" aria-label="Top 10 global de Billar">
            <div class="score-heading"><span>TOP 10 · PUNTOS</span><span class="score-heading-icon">◆</span></div>
            <div class="score-list">${globalLeaders.length ? globalLeaders.slice(0, 10).map((entry, index) => html`<div class=${`score-row ${entry.addr === me ? 'is-self' : ''}`} key=${entry.addr}><span class="rank-number">${index + 1}</span><button type="button" class="score-name profile-link" style=${nameStyleFor(entry.addr)} title=${`Ver perfil de ${entry.name || 'Jugador'}`} onClick=${() => onOpenProfile(entry.addr, entry.name || 'Jugador')}>${entry.name || 'Jugador'}${entry.addr === me ? ' · tú' : ''}</button><strong class="score-points">${Number(entry.points) || 0}<small> pts</small></strong></div>`) : html`<div class="empty-score">Todavía no hay puntos en Billar.</div>`}</div>
            <div class="score-footnote">Puntos acumulados en las cinco salas multijugador.</div>
          </section>`}
        </div>`}
        <div class="billiards-heading-score"><span>ROJAS/AZULES <b>${solidsRemaining}</b></span><span>AMARILLAS/VERDES <b>${stripesRemaining}</b></span>${solo && html`<span>PUNTOS LOCALES <b>${Number(game.scores?.[me]?.points) || 0}</b></span>`}</div>
      </div>
    </header>
    ${!solo && ['rolling', 'reroll', 'playing'].includes(game.phase) && turnQueue.length > 0 && html`<div class="billiards-turn-queue" aria-label="Próximos turnos"><strong>PRÓXIMOS TURNOS · ${turnQueue.length}</strong><span>${turnQueue.slice(0, 3).map((player, index) => `${index + 1}. `).join('')}${turnQueue.slice(0, 3).map((player) => profileButton(player, player.addr === me ? ' · tú' : '')).reduce((parts, button, index) => index ? [...parts, ' · ', button] : [button], [])}${turnQueue.length > 3 ? ` · +${turnQueue.length - 3}` : ''}</span></div>`}

    ${game.phase === 'lobby' ? html`
      <div class="billiards-lobby">
        <div class="billiards-lobby-copy"><strong>Dos jugadores · 7 bolas por equipo</strong><span>Ambos lanzan el dado. Quien saque más elige primero cualquiera de los cuatro colores; el rival elige otro distinto y quien ganó el dado comienza.</span></div>
        <div class="billiards-seats">
          ${Array.from({ length: 2 }, (_, index) => {
            const player = game.players[index];
            return html`<div class="billiards-seat ${player?.addr === me ? 'is-self' : ''}" key=${index}>
              <span class="billiards-seat-number">JUGADOR ${index + 1}</span>
              <strong>${player ? profileButton(player, player.addr === me ? ' · tú' : '') : 'Puesto libre'}</strong>
              <span class="billiards-seat-color" style=${player?.color ? { '--ball-color': optionForColor(player.color).hex } : {}}>${player?.color ? `${optionForColor(player.color).label} · 7 bolas` : player ? 'Elige un color' : 'Esperando jugador'}</span>
            </div>`;
          })}
        </div>
        ${turnQueue.length > 0 && html`<div class="billiards-turn-queue"><strong>EN ESPERA</strong><span>${turnQueue.map((player, index) => html`${index ? ' · ' : ''}${index + 1}. ${profileButton(player, player.addr === me ? ' · tú' : '')}`)}</span></div>`}
        ${isPlayer && html`
          <div class="billiards-lobby-actions">
            <button type="button" class="billiards-primary" disabled=${game.players.length !== 2} onClick=${startMatch}>INICIAR · LANZAR DADOS</button>
            <button type="button" class="billiards-secondary" onClick=${() => act({ type: 'billiardsLeave' })}>SALIR DE LA MESA</button>
          </div>
        `}
        <span class="billiards-status" role="status">${roomMessage}</span>
        <div class="billiards-score-list">
          ${(game.players || []).map((player) => html`<span key=${player.addr}>${player.name}: <b>${Number(game.scores?.[player.addr]?.points) || 0} pts</b></span>`)}
        </div>
      </div>
    ` : game.phase === 'rolling' || game.phase === 'reroll' || game.phase === 'rollReveal' ? html`
      <div class="billiards-roll-panel">
        <p>${game.phase === 'rollReveal'
          ? game.rollTie
            ? `Empate: estos resultados se mostrarán durante ${rollRevealSeconds} ${rollRevealSeconds === 1 ? 'segundo' : 'segundos'} y luego volverán a lanzar.`
            : `${rollRevealWinner?.name || 'El jugador con el dado más alto'} elige primero su color. La partida comienza en ${rollRevealSeconds} ${rollRevealSeconds === 1 ? 'segundo' : 'segundos'}.`
          : game.phase === 'reroll' && game.rollTie
            ? 'Empate: vuelvan a lanzar.'
            : 'Ambos jugadores lanzan. El dado más alto decide quién abre la partida.'}</p>
        <div class="billiards-roll-results">
          ${(game.matchPlayers || []).map((player, index) => {
            const dieValue = game.rolls?.[player.addr];
            const hasRolled = Number.isInteger(dieValue);
            return html`<div class=${`billiards-roll-player ${player.addr === me ? 'is-self' : ''}`} key=${player.addr}><span>JUGADOR ${index + 1} · ${optionForColor(player.color).label}</span><strong style=${{ '--die-color': hasRolled ? '#ffd166' : '#ffffff', '--die-ink': '#172033' }}>${hasRolled ? dieValue : ''}</strong><small>${profileButton(player)}</small></div>`;
          })}
        </div>
        ${game.phase !== 'rollReveal' && !spectator && isMatchPlayer && html`<div class="billiards-lobby-actions"><button type="button" class="billiards-primary" disabled=${Number.isInteger(game.rolls?.[me])} onClick=${rollDie}>${Number.isInteger(game.rolls?.[me]) ? 'ESPERANDO EL OTRO DADO' : game.rollTie ? 'LANZAR DE NUEVO' : 'LANZAR EL DADO'}</button><button type="button" class="billiards-secondary billiards-abandon-button" onClick=${() => act({ type: 'billiardsAbandon' })}>ABANDONAR PARTIDA</button></div>`}
        <span class="billiards-status" role="status">${game.phase === 'rollReveal'
          ? game.rollTie ? 'Empate: ambos dados están visibles. La tirada se repetirá automáticamente.' : `Ambos dados están visibles. ${rollRevealWinner?.name || 'El jugador con el dado más alto'} empieza la partida.`
          : spectator ? 'Estás viendo la tirada.' : Number.isInteger(game.rolls?.[me]) ? 'Tu dado ya quedó registrado.' : 'Pulsa para lanzar tu dado.'}</span>
      </div>
    ` : game.phase === 'choosingColor' ? html`
      <div class="billiards-roll-panel">
        <p>${colorPickerPlayer?.addr === me ? 'Te toca elegir primero' : `${colorPickerPlayer?.name || 'El otro jugador'} está eligiendo el color`}. Quien ganó el dado comienza la partida.</p>
        <div class="billiards-roll-results">
          ${(game.matchPlayers || []).map((player, index) => html`<div class=${`billiards-roll-player ${player.addr === me ? 'is-self' : ''}`} key=${player.addr}><span>JUGADOR ${index + 1} · ${player.color ? optionForColor(player.color).label : 'ELIGE COLOR'}</span><strong style=${player.color ? { '--die-color': optionForColor(player.color).hex, '--die-ink': ['red', 'blue'].includes(player.color) ? '#ffffff' : '#172033' } : { '--die-color': '#cbd5e1', '--die-ink': '#172033' }}>${Number.isInteger(game.rolls?.[player.addr]) ? game.rolls[player.addr] : '—'}</strong><small>${profileButton(player)}</small></div>`)}
        </div>
        ${canChooseColor ? html`<div class="billiards-color-picker">
          <span>${game.startingPlayer === me ? 'GANASTE EL DADO · ELIGE TU COLOR' : 'ELIGE UN COLOR DISTINTO'}</span>
          <div>${COLOR_OPTIONS.map((option) => {
            const taken = (game.matchPlayers || []).some((player) => player.addr !== me && player.color === option.color);
            const chosen = self?.color === option.color;
            return html`<button type="button" class=${`billiards-color-option ${chosen ? 'is-selected' : ''}`} style=${{ '--ball-color': option.hex }} disabled=${taken} aria-pressed=${chosen} onClick=${() => chooseColor(option.color)} key=${option.color}><i></i>${option.label}</button>`;
          })}</div>
        </div>` : null}
        <span class="billiards-status" role="status">${canChooseColor ? 'Elige cualquiera de los colores disponibles.' : `Esperando a ${colorPickerPlayer?.name || 'el jugador que elige'} para seleccionar un color distinto.`}</span>
        ${isMatchPlayer && html`<button type="button" class="billiards-secondary billiards-abandon-button" onClick=${() => act({ type: 'billiardsAbandon' })}>ABANDONAR PARTIDA</button>`}
      </div>
    ` : game.phase === 'complete' ? html`
      <div class="billiards-result">
        <${BilliardsTable} game=${game} balls=${visualBalls} cueBall=${visualCue} canAct=${false} selfGroup="" targetId=${targetId} setTargetId=${setTargetId} selectedBall=${selectedBall} pocketIndex=${pocketIndex} setPocketIndex=${setPocketIndex} plan=${null} guideEnd=${guideEnd} shotInFlight=${shotInFlight} flightProgress=${flightProgress} />
        <span class="billiards-result-icon">🏆</span>
        <strong>${game.winner?.name || 'Ganador'}</strong>
        <span>${game.winner?.reason === 'victoria por abandono' ? 'Ganó por abandono.' : game.winner?.reason === 'bola negra antes de limpiar todas las bolas' ? 'El rival metió la bola negra antes de limpiar todas sus bolas.' : '¡Bola negra embocada! Partida ganada.'}</span>
        <span>La mesa volverá automáticamente a la sala en 10 segundos.</span>
        <b>+${Number(game.winner?.points) || 100} puntos</b>
        ${game.winner?.streak >= 3 && html`<p>Ganó 3 partidas consecutivas: debe dejar la mesa durante 15 minutos.</p>`}
        ${game.winner?.cooldownUntil > now && html`<p>Podrá volver en ${formatWait(game.winner.cooldownUntil - now)}.</p>`}
        ${(game.matchPlayers || []).some((player) => player.addr === me) && html`<button type="button" class="billiards-primary" onClick=${() => act({ type: 'billiardsReturnLobby' })}>VOLVER A LA SALA</button>`}
      </div>
    ` : html`
      <div class="billiards-player-strip">
        ${(game.matchPlayers || []).map((player, index) => {
          const count = game.balls.filter((ball) => ball.group === player.group).length;
          return html`<div class=${`billiards-player-card ${game.turn === player.addr ? 'is-turn' : ''}`} key=${player.addr}>
            <span>JUGADOR ${index + 1}${player.addr === me ? ' · TÚ' : ''}</span>
            <strong>${profileButton(player)}</strong>
            <small class="billiards-player-color" style=${{ color: optionForColor(player.color).hex }}>${optionForColor(player.color).label}</small>
            <span class="billiards-ball-progress" role="img" aria-label=${`${count} de 7 bolas restantes`}>
              ${Array.from({ length: 7 }, (_, ballIndex) => html`<i class=${`billiards-progress-ball ${ballIndex < count ? 'is-remaining' : ''}`} style=${{ '--ball-color': optionForColor(player.color).hex }} aria-hidden="true" key=${ballIndex}></i>`)}
            </span>
            <b>${Number(game.scores?.[player.addr]?.points) || 0} pts</b>
          </div>`;
        })}
      </div>
      <${BilliardsTable} game=${game} balls=${visualBalls} cueBall=${visualCue} canAct=${canAct} canPlaceCue=${canPlaceCue} onPlaceCue=${placeCueFromPointer} selfGroup=${self?.group || ''} targetId=${targetId} setTargetId=${setTargetId} selectedBall=${selectedBall} pocketIndex=${pocketIndex} setPocketIndex=${setPocketIndex} plan=${plan} guideEnd=${guideEnd} shotInFlight=${shotInFlight} flightProgress=${flightProgress} onAimPointer=${aimFromPointer} />
      ${canPlaceCue ? html`
        <div class=${`billiards-spectator-status billiards-cue-placement-notice ${cuePlacementNotice ? 'has-cue-placement-error' : ''}`} role="status">${cuePlacementNotice || 'Falta: toca un espacio libre de la mesa para colocar la bola blanca y comenzar tu turno.'}</div>
      ` : canAct ? html`
        <div class="billiards-controls">
          <div class="billiards-shot-label"><strong>${selectedBall ? `Bola ${selectedBall.id}` : 'Selecciona una de tus bolas'}</strong><span>Tronera: ${POCKETS[pocketIndex].label}</span></div>
          <span class="billiards-aim-touch-hint">Arrastra sobre la mesa para orientar el taco; ajusta el ángulo para afinar.</span>
          <label class="billiards-range billiards-angle-control">ÁNGULO DEL TACO <b>${aimOffset}°</b><input type="range" min="-180" max="180" step="1" value=${aimOffset} onInput=${(event) => setAimOffset(Number(event.currentTarget.value))} /></label>
          <label class="billiards-range">POTENCIA <b>${power}%</b><input type="range" min="0" max="100" step="1" value=${power} onInput=${(event) => setPower(Number(event.currentTarget.value))} /></label>
          <button type="button" class="billiards-primary billiards-shoot-button" disabled=${!selectedBall} onPointerDown=${handleShootPointerDown} onClick=${handleShootClick}>TIRAR</button>
          <button type="button" class="billiards-secondary billiards-abandon-button" onClick=${() => act({ type: 'billiardsAbandon' })}>ABANDONAR PARTIDA</button>
        </div>
      ` : html`<div class="billiards-spectator-status" role="status">${solo && currentTurn?.addr === BOT_ADDR ? 'La máquina está pensando y preparando su tiro…' : spectator ? 'Estás viendo la partida como espectador.' : `Turno de ${currentTurn?.name || 'jugador'} · ${currentTurn ? optionForColor(currentTurn.color).label : ''}`} ${!spectator && isMatchPlayer && html`<button type="button" class="billiards-secondary billiards-abandon-button" onClick=${() => act({ type: 'billiardsAbandon' })}>ABANDONAR PARTIDA</button>`}</div>`}
      <div class="billiards-status" role="status">${game.cueBallInHand && canPlaceCue ? 'Coloca la bola blanca en una zona libre de la mesa.' : canAct && ownBalls.length === 0 ? '¡Ya metiste todas tus bolas! Apunta a la bola negra para ganar.' : game.lastShot?.text || ''}</div>
    `}
    ${game.phase === 'complete' && !shotInFlight && !resultAnimationPending && !resultDialogDismissed && html`
      <div class="billiards-win-backdrop">
        <section class="billiards-win-dialog" role="dialog" aria-modal="true" aria-labelledby="billiards-win-title">
          <button type="button" class="result-window-close" aria-label="Cerrar resultado" title="Cerrar resultado" onClick=${() => setResultDialogDismissed(true)}>×</button>
          <span class="billiards-win-trophy" aria-hidden="true">🏆</span>
          <span class="billiards-win-kicker">PARTIDA TERMINADA</span>
          <h2 id="billiards-win-title">${game.winner?.name || 'Ganador'}</h2>
          <p>${game.winner?.reason === 'victoria por abandono' ? 'Ganó por abandono.' : game.winner?.reason === 'bola negra antes de limpiar todas las bolas' ? 'Ganó: el rival metió la bola negra antes de limpiar sus bolas.' : '¡Metió la bola negra y ganó!'}</p>
          <strong class="billiards-win-prize">+${Number(game.winner?.points) || 100} puntos</strong>
          <button type="button" class="billiards-secondary" onClick=${() => setResultDialogDismissed(true)}>CERRAR</button>
          ${(game.matchPlayers || []).some((player) => player.addr === me) && html`<button type="button" class="billiards-primary" onClick=${() => act({ type: 'billiardsReturnLobby' })}>VOLVER A LA SALA</button>`}
        </section>
      </div>
    `}
    ${false && globalLeaderboardOpen && !solo && html`
      <div class="global-score-backdrop" role="presentation" onClick=${() => setGlobalLeaderboardOpen(false)}>
        <section class="global-score-dialog billiards-global-dialog" id="billiards-global-leaderboard" role="dialog" aria-modal="true" aria-labelledby="billiards-global-title" onClick=${(event) => event.stopPropagation()}>
          <button type="button" class="global-score-close" aria-label="Cerrar clasificación" onClick=${() => setGlobalLeaderboardOpen(false)}>×</button>
          <span class="global-score-kicker">BILLAR · CINCO SALAS</span>
          <h2 class="global-score-title" id="billiards-global-title">TOP 10 · PUNTOS</h2>
          <div class="score-list">
            ${globalLeaders.length ? globalLeaders.slice(0, 10).map((entry, index) => html`
              <div class=${`score-row ${entry.addr === me ? 'is-self' : ''}`} key=${entry.addr}>
                <span class="rank-number">${index + 1}</span>
                <span class="score-name">${entry.name || 'Jugador'}${entry.addr === me ? ' · tú' : ''}</span>
                <strong class="score-points">${Number(entry.points) || 0}<small> pts</small></strong>
              </div>
            `) : html`<div class="empty-score">Todavía no hay puntos en Billar.</div>`}
          </div>
          <span class="global-score-note">Puntos acumulados en las cinco salas multijugador.</span>
        </section>
      </div>
    `}
  </section>`;
}
