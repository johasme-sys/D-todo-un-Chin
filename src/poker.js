import { h, useEffect, useReducer, useRef, useState } from './preact.js';
import htm from './htm.js';

const html = htm.bind(h);
export const POKER_ROOM_ID = 'poker-sala-global';
export const POKER_ROOM_IDS = Array.from({ length: 5 }, (_, index) => index === 0 ? POKER_ROOM_ID : `${POKER_ROOM_ID}-${index + 1}`);
export const POKER_COOLDOWN_MS = 15 * 60 * 1000;
const BOT_ADDR = 'poker-maquina-local';
const SOLO_POKER_STORAGE_KEY = 'trivia-solo-poker-v1';
const BET_OPTIONS = [10, 25, 50, 100];
const SUITS = ['spades', 'hearts', 'diamonds', 'clubs'];
const SUIT_GLYPHS = { spades: '♠', hearts: '♥', diamonds: '♦', clubs: '♣' };
const RANK_LABELS = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K' };

export const POKER_INITIAL_STATE = {
  roomId: POKER_ROOM_ID,
  phase: 'lobby',
  players: [],
  turnQueue: [],
  dealerAddr: '',
  handDealerAddr: '',
  balances: {},
  cooldowns: {},
  scores: {},
  badgeCounts: {},
  handId: '',
  handPlayers: [],
  deck: [],
  deckIndex: 0,
  communityCard: null,
  communityRevealed: false,
  readyPlayers: [],
  bettingRound: 0,
  turnIndex: 0,
  acted: [],
  pot: 0,
  currentBet: 0,
  minRaise: 10,
  handContributions: {},
  lastBetAction: null,
  lastSideBetAction: null,
  sidePots: { blackPair: 0, triple: 0 },
  sidePotPlayers: { blackPair: [], triple: [] },
  sidePotJoinOpen: { blackPair: true, triple: true },
  handBets: {},
  lastSideAwardEvent: null,
  lastHand: null,
  champion: null,
  rulesVersion: 1,
};

function readSoloPokerState(addr) {
  try {
    const saved = JSON.parse(window.localStorage.getItem(`${SOLO_POKER_STORAGE_KEY}:${encodeURIComponent(String(addr || 'guest'))}`) || 'null');
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return { ...POKER_INITIAL_STATE };
    return { ...POKER_INITIAL_STATE, ...saved, roomId: POKER_ROOM_ID };
  } catch { return { ...POKER_INITIAL_STATE }; }
}

export function createPokerDeck() {
  return SUITS.flatMap((suit) => Array.from({ length: 13 }, (_, index) => ({
    rank: index + 1,
    suit,
  })));
}

export function shufflePokerDeck() {
  const deck = createPokerDeck();
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function validDeck(deck) {
  if (!Array.isArray(deck) || deck.length !== 52) return false;
  const seen = new Set();
  for (const card of deck) {
    if (!card || !Number.isInteger(card.rank) || card.rank < 1 || card.rank > 13 || !SUITS.includes(card.suit)) return false;
    const key = `${card.rank}:${card.suit}`;
    if (seen.has(key)) return false;
    seen.add(key);
  }
  return seen.size === 52;
}

function activeHandPlayers(handPlayers) {
  return handPlayers.filter((player) => !player.folded);
}

function nextActiveIndex(handPlayers, fromIndex, acted, balances = {}) {
  for (let offset = 1; offset <= handPlayers.length; offset++) {
    const index = (fromIndex + offset) % handPlayers.length;
    const player = handPlayers[index];
    const balance = Number(balances?.[player?.addr]);
    if (!player.folded && (!Number.isFinite(balance) || balance > 0) && !acted.includes(player.addr)) return index;
  }
  return -1;
}

function currentPokerTurnIndex(state) {
  const handPlayers = Array.isArray(state?.handPlayers) ? state.handPlayers : [];
  if (!handPlayers.length) return 0;
  const start = Number.isInteger(state.turnIndex)
    ? ((state.turnIndex % handPlayers.length) + handPlayers.length) % handPlayers.length
    : 0;
  const acted = new Set(Array.isArray(state.acted) ? state.acted : []);
  for (let offset = 0; offset < handPlayers.length; offset++) {
    const index = (start + offset) % handPlayers.length;
    const player = handPlayers[index];
    const balance = Number(state?.balances?.[player?.addr]);
    if (player && !player.folded && (!Number.isFinite(balance) || balance > 0) && !acted.has(player.addr)) return index;
  }
  return start;
}

function nextPokerDealer(players, currentAddr) {
  const roster = (Array.isArray(players) ? players : []).filter((player) => player.addr !== BOT_ADDR);
  if (!roster.length) return '';
  const index = roster.findIndex((player) => player.addr === currentAddr);
  return index < 0 ? roster[0].addr : roster[(index + 1) % roster.length].addr;
}

function payoutShares(pool, winners) {
  if (!pool || !winners.length) return [];
  const share = Math.floor(pool / winners.length);
  const remainder = pool - share * winners.length;
  return winners.map((player, index) => ({ player, amount: share + (index < remainder ? 1 : 0) }));
}

function distribute(pool, winners, balances) {
  if (!pool || !winners.length) return balances;
  const next = { ...balances };
  payoutShares(pool, winners).forEach(({ player, amount }) => {
    next[player.addr] = (Number(next[player.addr]) || 0) + amount;
  });
  return next;
}

function cardHighValue(rank) {
  return rank === 1 ? 14 : rank;
}

function evaluateFiveCardPokerHand(cards) {
  const rankName = (rank) => ({ 11: 'J', 12: 'Q', 13: 'K', 14: 'A' }[rank] || String(rank));
  const scaleName = (high) => high === 5
    ? 'Escala del 1 al 5'
    : `Escala del ${high - 4} al ${high}`;
  const suitName = { spades: 'picas', hearts: 'corazones', diamonds: 'diamantes', clubs: 'tréboles' };
  const ranks = cards.map((card) => cardHighValue(card.rank)).sort((a, b) => b - a);
  const counts = new Map();
  ranks.forEach((rank) => counts.set(rank, (counts.get(rank) || 0) + 1));
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const uniqueRanks = [...counts.keys()].sort((a, b) => b - a);
  if (uniqueRanks.includes(14)) uniqueRanks.push(1);
  let straightHigh = 0;
  for (let index = 0; index <= uniqueRanks.length - 5; index++) {
    const run = uniqueRanks.slice(index, index + 5);
    if (run.every((rank, offset) => rank === run[0] - offset)) {
      straightHigh = run[0];
      break;
    }
  }
  const flushSuit = cards.every((card) => card.suit === cards[0]?.suit) ? cards[0]?.suit : '';
  const kickersFor = (excludedRanks) => ranks.filter((rank) => !excludedRanks.includes(rank));

  if (flushSuit && straightHigh) {
    return {
      tier: 7,
      name: `Royal de ${suitName[flushSuit]} · ${scaleName(straightHigh)}`,
      tie: [straightHigh],
    };
  }

  const quads = groups.find((entry) => entry[1] === 4)?.[0];
  if (quads) return { tier: 6, name: `Póker de ${rankName(quads)}`, tie: [quads, ...kickersFor([quads])] };

  if (flushSuit) {
    return { tier: 5, name: `Flor de ${suitName[flushSuit]} · carta alta ${rankName(ranks[0])}`, tie: ranks.slice() };
  }
  if (straightHigh) return { tier: 4, name: scaleName(straightHigh), tie: [straightHigh] };

  const trips = groups.filter((entry) => entry[1] === 3).map((entry) => entry[0]).sort((a, b) => b - a);
  if (trips.length) {
    const trip = trips[0];
    return { tier: 3, name: `Trío de ${rankName(trip)}`, tie: [trip, ...kickersFor([trip])] };
  }

  const pairs = groups.filter((entry) => entry[1] === 2).map((entry) => entry[0]).sort((a, b) => b - a);
  if (pairs.length >= 2) {
    const highPair = pairs[0];
    const lowPair = pairs[1];
    const kicker = ranks.find((rank) => rank !== highPair && rank !== lowPair) || 0;
    return { tier: 2, name: `Dos pares de ${rankName(highPair)} y ${rankName(lowPair)}`, tie: [highPair, lowPair, kicker] };
  }
  if (pairs.length) {
    const pair = pairs[0];
    return { tier: 1, name: `Un par de ${rankName(pair)}`, tie: [pair, ...kickersFor([pair])] };
  }
  return { tier: 0, name: `Carta alta ${rankName(ranks[0] || 0)}`, tie: ranks.slice() };
}

function evaluatePokerHand(cards) {
  const usable = Array.isArray(cards)
    ? cards.filter((card) => card && Number.isInteger(card.rank) && SUITS.includes(card.suit))
    : [];
  if (!usable.length) return { tier: 0, name: 'Carta alta', tie: [] };

  const allRanks = usable.map((card) => cardHighValue(card.rank)).sort((a, b) => b - a);
  const evaluate = (selection) => {
    const hand = evaluateFiveCardPokerHand(selection);
    // If the winning category and its combination are tied, use every
    // remaining owned card as successive kicker cards, as specified for this game.
    return { ...hand, tie: [...hand.tie, ...allRanks], cards: selection.map((card) => ({ ...card })) };
  };

  if (usable.length < 5) return evaluate(usable);
  let best = null;
  const selection = [];
  const visit = (start) => {
    if (selection.length === 5) {
      const candidate = evaluate(selection);
      if (!best || compareHands(candidate, best) > 0) best = candidate;
      return;
    }
    const needed = 5 - selection.length;
    for (let index = start; index <= usable.length - needed; index++) {
      selection.push(usable[index]);
      visit(index + 1);
      selection.pop();
    }
  };
  visit(0);
  return best || evaluate(usable);
}

function compareHands(a, b) {
  if (a.tier !== b.tier) return a.tier - b.tier;
  const length = Math.max(a.tie.length, b.tie.length);
  for (let i = 0; i < length; i++) {
    const difference = (a.tie[i] || 0) - (b.tie[i] || 0);
    if (difference) return difference;
  }
  return 0;
}

function hasBlackPair(cards) {
  const ranks = new Map();
  cards.forEach((card) => {
    if (card.suit === 'spades' || card.suit === 'clubs') ranks.set(card.rank, (ranks.get(card.rank) || 0) + 1);
  });
  return [...ranks.values()].some((count) => count >= 2);
}

function hasTriple(cards) {
  const ranksBySuit = new Map();
  (Array.isArray(cards) ? cards : []).forEach((card) => {
    if (!card || !SUITS.includes(card.suit) || !Number.isInteger(card.rank) || card.rank < 1 || card.rank > 13) return;
    if (!ranksBySuit.has(card.suit)) ranksBySuit.set(card.suit, new Set());
    const ranks = ranksBySuit.get(card.suit);
    const rank = cardHighValue(card.rank);
    ranks.add(rank);
    if (rank === 14) ranks.add(1); // Ace can be low in A-2-3 or high in Q-K-A.
  });
  return [...ranksBySuit.values()].some((ranks) => {
    for (let start = 1; start <= 12; start++) {
      if (ranks.has(start) && ranks.has(start + 1) && ranks.has(start + 2)) return true;
    }
    return false;
  });
}

function winningBlackPair(cards) {
  const ranks = new Map();
  for (const card of Array.isArray(cards) ? cards : []) {
    if (!card || !['spades', 'clubs'].includes(card.suit)) continue;
    const matching = ranks.get(card.rank) || [];
    matching.push(card);
    if (matching.length >= 2) return matching.slice(0, 2).map((item) => ({ rank: item.rank, suit: item.suit }));
    ranks.set(card.rank, matching);
  }
  return [];
}

function winningTriple(cards) {
  const validCards = (Array.isArray(cards) ? cards : []).filter((card) => (
    card && SUITS.includes(card.suit) && Number.isInteger(card.rank) && card.rank >= 1 && card.rank <= 13
  ));
  for (let start = 1; start <= 12; start++) {
    for (const suit of SUITS) {
      const combination = [start, start + 1, start + 2].map((rank) => validCards.find((card) => {
        if (card.suit !== suit) return false;
        const value = start === 1 && card.rank === 1 ? 1 : cardHighValue(card.rank);
        return value === rank;
      }));
      if (combination.every(Boolean)) return combination.map((card) => ({ rank: card.rank, suit: card.suit }));
    }
  }
  return [];
}

function winningSideBetCards(cards, betKey) {
  return betKey === 'blackPair' ? winningBlackPair(cards)
    : betKey === 'triple' ? winningTriple(cards) : [];
}

// Side bets are resolved as soon as a dealt card makes a qualifying pattern
// possible. If multiple participants qualify on the same deal, they split the
// pool; later hands can join a carry-over pool only after the next hand begins.
function resolveSidePotsOnDeal(state, timestamp) {
  const active = (state.handPlayers || []).filter((player) => !player.folded);
  const community = state.communityRevealed && state.communityCard ? [state.communityCard] : [];
  const definitions = [
    { key: 'blackPair', name: 'Par negro', qualifies: hasBlackPair },
    { key: 'triple', name: 'Tripleta', qualifies: hasTriple },
  ];
  let balances = state.balances || {};
  const sidePots = { ...(state.sidePots || { blackPair: 0, triple: 0 }) };
  const priorPlayers = state.sidePotPlayers || {};
  const sidePotPlayers = {
    blackPair: Array.isArray(priorPlayers.blackPair) ? priorPlayers.blackPair : [],
    triple: Array.isArray(priorPlayers.triple) ? priorPlayers.triple : [],
  };
  const sidePotJoinOpen = { ...(state.sidePotJoinOpen || {}) };
  const awards = [];

  definitions.forEach((definition) => {
    const pool = Math.max(0, Number(sidePots[definition.key]) || 0);
    const participants = [...new Set(sidePotPlayers[definition.key])];
    if (pool <= 0 || participants.length < 2) return;
    const eligible = active.filter((player) => participants.includes(player.addr)
      && definition.qualifies([...(player.cards || []), ...community]));
    if (!eligible.length) return;

    balances = distribute(pool, eligible, balances);
    payoutShares(pool, eligible).forEach(({ player, amount }) => {
      awards.push({
        type: 'side', addr: player.addr, name: player.name,
        handName: definition.name, prize: amount,
        cards: winningSideBetCards([...(player.cards || []), ...community], definition.key),
      });
    });
    sidePots[definition.key] = 0;
    sidePotPlayers[definition.key] = [];
    sidePotJoinOpen[definition.key] = false;
  });

  if (!awards.length) return state;
  const scores = { ...(state.scores || {}) };
  awards.forEach((award) => {
    const previous = scores[award.addr] || { name: award.name || 'Jugador', points: 0 };
    scores[award.addr] = {
      name: String(award.name || previous.name || 'Jugador'),
      points: (Number(previous.points) || 0) + (Number(award.prize) || 0),
    };
  });
  const at = Number(timestamp) || 0;
  const id = `${state.handId || 'hand'}:${Number(state.deckIndex) || 0}:${at}:${awards.map((award) => award.handName).join('+')}`;
  return {
    ...state,
    balances,
    scores,
    sidePots,
    sidePotPlayers,
    sidePotJoinOpen,
    lastSideAwardEvent: { id, handId: state.handId, awards, at },
  };
}

function admitPokerWaitlist(state, timestamp = 0) {
  if (state.phase !== 'lobby' || !Array.isArray(state.turnQueue) || !state.turnQueue.length) return state;
  const players = [...(state.players || [])];
  const balances = { ...(state.balances || {}) };
  const cooldowns = { ...(state.cooldowns || {}) };
  const turnQueue = [];
  for (const queued of state.turnQueue) {
    if (!queued?.addr || players.some((player) => player.addr === queued.addr)) continue;
    if ((Number(cooldowns[queued.addr]) || 0) > timestamp) {
      turnQueue.push(queued);
      continue;
    }
    if (players.length < 4) {
      if (cooldowns[queued.addr]) {
        delete cooldowns[queued.addr];
        balances[queued.addr] = 500;
      }
      if (!(queued.addr in balances)) balances[queued.addr] = 500;
      players.push({ addr: queued.addr, name: String(queued.name || 'Jugador').slice(0, 40) });
    } else {
      turnQueue.push(queued);
    }
  }
  if (players.length === (state.players || []).length && turnQueue.length === state.turnQueue.length
    && balances === state.balances && cooldowns === state.cooldowns) return state;
  return { ...state, players, balances, cooldowns, turnQueue };
}

function settleMainPot(state, evaluated, showdownWinners, forcedWinnerAddr = '', abandoned = false) {
  const pot = Math.max(0, Number(state.pot) || 0);
  const eligibleShowdownWinners = forcedWinnerAddr
    ? evaluated.filter((item) => item.player.addr === forcedWinnerAddr)
    : showdownWinners;
  if (abandoned || !state.handContributions || !Object.keys(state.handContributions).length) {
    const mainPool = abandoned ? Math.floor(pot / 2) : pot;
    const mainAwards = payoutShares(mainPool, eligibleShowdownWinners.map((item) => item.player)).map(({ player, amount }) => {
      const winningHand = eligibleShowdownWinners.find((item) => item.player.addr === player.addr)?.hand;
      return {
        addr: player.addr, name: player.name,
        handName: abandoned ? 'Ganó por abandono' : winningHand?.name || 'Carta alta',
        prize: amount,
        cards: winningHand?.cards || [],
      };
    });
    return { mainPool, mainAwards, balances: distribute(mainPool, eligibleShowdownWinners.map((item) => item.player), state.balances) };
  }

  const contributions = (state.handPlayers || []).map((player) => ({
    player,
    amount: Math.max(0, Math.floor(Number(state.handContributions[player.addr]) || 0)),
  })).filter((entry) => entry.amount > 0);
  const contributionTotal = contributions.reduce((sum, entry) => sum + entry.amount, 0);
  if (!contributionTotal || contributionTotal !== pot) {
    const mainAwards = payoutShares(pot, eligibleShowdownWinners.map((item) => item.player)).map(({ player, amount }) => {
      const winningHand = eligibleShowdownWinners.find((item) => item.player.addr === player.addr)?.hand;
      return {
        addr: player.addr, name: player.name,
        handName: winningHand?.name || 'Carta alta',
        prize: amount,
        cards: winningHand?.cards || [],
      };
    });
    return { mainPool: pot, mainAwards, balances: distribute(pot, eligibleShowdownWinners.map((item) => item.player), state.balances) };
  }

  const levels = [...new Set(contributions.map((entry) => entry.amount))].sort((a, b) => a - b);
  let previousLevel = 0;
  let balances = state.balances;
  const mainAwards = [];
  for (const level of levels) {
    const contributors = contributions.filter((entry) => entry.amount >= level);
    const layerAmount = (level - previousLevel) * contributors.length;
    previousLevel = level;
    if (layerAmount <= 0) continue;
    const contributorAddrs = new Set(contributors.map((entry) => entry.player.addr));
    let eligible = evaluated.filter((item) => contributorAddrs.has(item.player.addr));
    if (forcedWinnerAddr) eligible = eligible.filter((item) => item.player.addr === forcedWinnerAddr);
    // A contribution tier with no live player who matched it is uncalled/folded
    // money; never award it to a shorter stack that did not reach this tier.
    if (!eligible.length) continue;
    const bestHand = eligible.reduce((best, item) => compareHands(item.hand, best) > 0 ? item.hand : best, eligible[0].hand);
    const layerWinners = eligible.filter((item) => compareHands(item.hand, bestHand) === 0).map((item) => item.player);
    balances = distribute(layerAmount, layerWinners, balances);
    payoutShares(layerAmount, layerWinners).forEach(({ player, amount }) => {
      const winningHand = eligible.find((item) => item.player.addr === player.addr)?.hand;
      mainAwards.push({
        addr: player.addr, name: player.name,
        handName: forcedWinnerAddr ? 'Ganó por abandono' : winningHand?.name || bestHand.name || 'Carta alta',
        prize: amount,
        cards: winningHand?.cards || [],
      });
    });
  }
  return { mainPool: pot, mainAwards, balances };
}

function finishPokerHand(state, timestamp, forcedWinnerAddr = '', abandoned = false) {
  const active = activeHandPlayers(state.handPlayers);
  if (!active.length) return { ...state, phase: 'lobby', handPlayers: [], pot: 0, acted: [] };
  const evaluated = active.map((player) => {
    const cards = [...player.cards, ...(state.communityCard ? [state.communityCard] : [])];
    return { player, cards, hand: evaluatePokerHand(cards) };
  });
  let winners;
  if (forcedWinnerAddr) {
    winners = evaluated.filter((item) => item.player.addr === forcedWinnerAddr);
  } else {
    const best = evaluated.reduce((current, item) => compareHands(item.hand, current) > 0 ? item.hand : current, evaluated[0].hand);
    winners = evaluated.filter((item) => compareHands(item.hand, best) === 0);
  }
  const winnerPlayers = winners.map((item) => item.player);
  const settledMainPot = settleMainPot(state, evaluated, winners, forcedWinnerAddr, abandoned);
  const mainPool = settledMainPot.mainPool;
  const mainAwards = settledMainPot.mainAwards;
  let balances = settledMainPot.balances;
  const sidePots = { ...(state.sidePots || { blackPair: 0, triple: 0 }) };
  const priorSidePotPlayers = state.sidePotPlayers || {};
  const sidePotPlayers = {
    blackPair: Array.isArray(priorSidePotPlayers.blackPair) ? priorSidePotPlayers.blackPair : [],
    triple: Array.isArray(priorSidePotPlayers.triple) ? priorSidePotPlayers.triple : [],
  };
  const sideBetParticipants = {
    blackPair: [...new Set(sidePotPlayers.blackPair || [])].filter(Boolean),
    triple: [...new Set(sidePotPlayers.triple || [])].filter(Boolean),
  };
  const blackWinners = sideBetParticipants.blackPair.length >= 2
    ? evaluated.filter((item) => sideBetParticipants.blackPair.includes(item.player.addr) && hasBlackPair(item.cards)).map((item) => item.player)
    : [];
  const tripleWinners = sideBetParticipants.triple.length >= 2
    ? evaluated.filter((item) => sideBetParticipants.triple.includes(item.player.addr) && hasTriple(item.cards)).map((item) => item.player)
    : [];
  const blackAward = blackWinners.length
    ? abandoned ? Math.floor((Number(sidePots.blackPair) || 0) / 2) : sidePots.blackPair
    : 0;
  const tripleAward = tripleWinners.length
    ? abandoned ? Math.floor((Number(sidePots.triple) || 0) / 2) : sidePots.triple
    : 0;
  const sideAwards = [
    ...payoutShares(blackAward, blackWinners).map(({ player, amount }) => ({
      addr: player.addr, name: player.name, handName: 'Par negro', prize: amount,
      cards: winningSideBetCards(evaluated.find((item) => item.player.addr === player.addr)?.cards || [], 'blackPair'),
    })),
    ...payoutShares(tripleAward, tripleWinners).map(({ player, amount }) => ({
      addr: player.addr, name: player.name, handName: 'Tripleta', prize: amount,
      cards: winningSideBetCards(evaluated.find((item) => item.player.addr === player.addr)?.cards || [], 'triple'),
    })),
  ];
  const finalSideAwardEvent = sideAwards.length ? {
    id: `${state.handId || 'hand'}:${Number(timestamp) || 0}:showdown`,
    handId: state.handId,
    awards: sideAwards.map((award) => ({ ...award, type: 'side' })),
    at: Number(timestamp) || 0,
  } : state.lastSideAwardEvent || null;
  if (blackWinners.length) balances = distribute(blackAward, blackWinners, balances);
  if (tripleWinners.length) balances = distribute(tripleAward, tripleWinners, balances);
  if (blackWinners.length) {
    sidePots.blackPair = 0;
    sidePotPlayers.blackPair = [];
  }
  if (tripleWinners.length) {
    sidePots.triple = 0;
    sidePotPlayers.triple = [];
  }

  // An extra bet is valid only when at least two players joined that side pot.
  // If just one player opted in, return their entire contribution when the hand settles.
  ['blackPair', 'triple'].forEach((bet) => {
    const participants = sideBetParticipants[bet];
    if (participants.length >= 2) return;
    if (participants.length === 1 && (Number(sidePots[bet]) || 0) > 0) {
      const addr = participants[0];
      balances = {
        ...balances,
        [addr]: (Number(balances[addr]) || 0) + (Number(sidePots[bet]) || 0),
      };
    }
    sidePots[bet] = 0;
    sidePotPlayers[bet] = [];
  });

  // Poker chips are independent of the app's badge-progress total. Keep seats,
  // balances, and the current hand rotation intact; no chip threshold ends play.
  const champion = null;
  const badgeCounts = state.badgeCounts || {};
  const cooldowns = state.cooldowns || {};
  const players = state.players;

  const winningHand = winners[0]?.hand || { name: forcedWinnerAddr ? 'Ganó por abandono' : 'Carta alta' };
  const scores = { ...(state.scores || {}) };
  [...mainAwards, ...sideAwards].forEach((award) => {
    const previous = scores[award.addr] || { name: award.name || 'Jugador', points: 0 };
    scores[award.addr] = {
      name: String(award.name || previous.name || 'Jugador'),
      points: (Number(previous.points) || 0) + (Number(award.prize) || 0),
    };
  });

  const lastHand = {
    handId: state.handId,
    abandoned: !!abandoned,
    completedAt: Number(timestamp) || 0,
    pot: state.pot,
    winners: winnerPlayers.map((player) => ({ addr: player.addr, name: player.name })),
    winnerAwards: mainAwards,
    sideAwards,
    handName: forcedWinnerAddr ? 'Ganó por abandono' : winningHand.name,
    sideAwarded: { blackPair: blackAward, triple: tripleAward },
    sideCarry: { ...sidePots },
    champion: champion?.addr || '',
    championName: champion?.name || '',
    cardsByPlayer: state.handPlayers.map((player) => ({ addr: player.addr, name: player.name, cards: player.cards.slice(), folded: player.folded })),
    communityCard: state.communityCard,
  };
  const completedState = admitPokerWaitlist({
    ...state,
    phase: 'lobby',
    players,
    balances,
    badgeCounts,
    scores,
    cooldowns,
    sidePots,
    sidePotPlayers,
    sidePotJoinOpen: {
      blackPair: !(Number(sidePots.blackPair) > 0),
      triple: !(Number(sidePots.triple) > 0),
    },
    pot: 0,
    handId: '',
    handPlayers: state.handPlayers,
    deck: [],
    deckIndex: 0,
    communityRevealed: true,
    bettingRound: 0,
    turnIndex: 0,
    acted: [],
    handBets: {},
    readyPlayers: [],
    lastHand,
    lastSideAwardEvent: finalSideAwardEvent,
    champion: champion?.addr || null,
  }, timestamp);
  return {
    ...completedState,
    dealerAddr: nextPokerDealer(completedState.players, state.handDealerAddr || state.dealerAddr),
    handDealerAddr: '',
  };
}

function advanceBetting(state, timestamp) {
  const active = activeHandPlayers(state.handPlayers);
  if (active.length === 1) return finishPokerHand(state, timestamp, active[0].addr);
  const lastBettingRound = Number(state.rulesVersion) >= 4 || Number(state.rulesVersion) >= 3 ? 3 : Number(state.rulesVersion) >= 2 ? 4 : 3;
  if (state.bettingRound >= lastBettingRound) return finishPokerHand(state, timestamp);
  if (Number(state.rulesVersion) >= 4) {
    const dealerIndex = state.handPlayers.findIndex((player) => player.addr === state.handDealerAddr);
    return {
      ...state,
      phase: 'dealing',
      readyPlayers: [],
      handBets: {},
      currentBet: 0,
      acted: [],
      lastBetAction: null,
      turnIndex: dealerIndex < 0 ? 0 : (dealerIndex + 1) % state.handPlayers.length,
    };
  }

  let deckIndex = state.deckIndex;
  const handPlayers = state.handPlayers.map((player) => {
    const card = state.deck[deckIndex];
    deckIndex += 1;
    return { ...player, cards: [...player.cards, card], acted: false };
  });
  const nextRound = state.bettingRound + 1;
  const nextTurn = handPlayers.findIndex((player) => !player.folded);
  return {
    ...state,
    handPlayers,
    deckIndex,
    bettingRound: nextRound,
    sidePotJoinOpen: { blackPair: false, triple: false },
    turnIndex: nextTurn < 0 ? 0 : nextTurn,
    acted: [],
    communityRevealed: nextRound >= 1,
  };
}

function abandonPokerPlayer(state, addr, timestamp) {
  if (!addr) return state;
  const turnQueue = (state.turnQueue || []).filter((player) => player.addr !== addr);
  if (state.phase === 'lobby') {
    const players = (state.players || []).filter((player) => player.addr !== addr);
    const dealerAddr = state.dealerAddr === addr ? (players[0]?.addr || '') : state.dealerAddr;
    if (players.length === (state.players || []).length && turnQueue.length === (state.turnQueue || []).length && dealerAddr === state.dealerAddr) return state;
    return admitPokerWaitlist({ ...state, players, turnQueue, dealerAddr }, timestamp);
  }
  if (state.phase !== 'betting') {
    return turnQueue.length === (state.turnQueue || []).length ? state : { ...state, turnQueue };
  }
  const handIndex = (state.handPlayers || []).findIndex((player) => player.addr === addr);
  const players = (state.players || []).filter((player) => player.addr !== addr);
  if (handIndex < 0 || state.handPlayers[handIndex].folded) {
    if (players.length === (state.players || []).length && turnQueue.length === (state.turnQueue || []).length) return state;
    return { ...state, players, turnQueue };
  }
  const handPlayers = state.handPlayers.map((player) => player.addr === addr ? { ...player, folded: true, acted: true } : player);
  const acted = state.acted.includes(addr) ? state.acted : [...state.acted, addr];
  const next = { ...state, players, turnQueue, handPlayers, acted };
  const active = activeHandPlayers(handPlayers);
  // Leaving the table concedes the current hand immediately. The remaining
  // active players settle the pot using the cards already dealt.
  if (active.length) return finishPokerHand(next, timestamp, active.length === 1 ? active[0].addr : '', true);
  return next;
}

function isLocalPokerMatch(state) {
  return (state?.players || []).some((player) => player.addr === BOT_ADDR);
}

export function pokerReducer(state, payload) {
  if (!payload) return state;
  if (payload.roomId && payload.roomId !== (state.roomId || POKER_ROOM_ID)) return state;

  if (payload.type === '__reset__') return POKER_INITIAL_STATE;
  if (payload.type === 'badgeCycleReset') {
    const cycle = String(payload.cycle || '');
    if (payload.verifiedBadgeCycleReset !== true || payload.resetScoreboards !== true
      || !cycle || (state.scoreResetCycle && String(state.scoreResetCycle) >= cycle)) return state;
    return { ...state, scores: {}, scoreResetCycle: cycle };
  }

  if (payload.type === 'pokerQueueJoin') {
    const addr = String(payload._from || '');
    if (!addr || state.players.some((player) => player.addr === addr)
      || (state.turnQueue || []).some((player) => player.addr === addr)
      || (Number(state.cooldowns?.[addr]) || 0) > Number(payload._ts || 0)) return state;
    const turnQueue = [...(state.turnQueue || []), {
      addr,
      name: String(payload.name || 'Jugador').trim().slice(0, 40) || 'Jugador',
    }];
    return admitPokerWaitlist({ ...state, turnQueue }, Number(payload._ts) || 0);
  }

  if (payload.type === 'pokerQueueLeave') {
    if (!payload._from || !(state.turnQueue || []).some((player) => player.addr === payload._from)) return state;
    return { ...state, turnQueue: state.turnQueue.filter((player) => player.addr !== payload._from) };
  }

  if (payload.type === 'pokerAbandon') return abandonPokerPlayer(state, String(payload._from || ''), Number(payload._ts) || 0);

  if (payload.type === 'pokerJoin') {
    const addr = String(payload._from || '');
    if (!addr || state.phase !== 'lobby') return state;
    const cooldownUntil = Number(state.cooldowns?.[addr]) || 0;
    if (cooldownUntil > Number(payload._ts || 0)) return state;
    const name = String(payload.name || 'Jugador').trim().slice(0, 40) || 'Jugador';
    const current = state.players.find((player) => player.addr === addr);
    if (!current && state.players.length >= 4) return state;
    const cooldowns = { ...(state.cooldowns || {}) };
    const balances = { ...(state.balances || {}) };
    if (cooldownUntil && cooldownUntil <= Number(payload._ts || 0)) {
      delete cooldowns[addr];
      balances[addr] = 500;
    }
    if (!(addr in balances)) balances[addr] = 500;
    const players = current
      ? (current.name === name ? state.players : state.players.map((player) => player.addr === addr ? { ...player, name } : player))
      : [...state.players, { addr, name }];
    const dealerAddr = state.dealerAddr && players.some((player) => player.addr === state.dealerAddr)
      ? state.dealerAddr : players[0]?.addr || '';
    if (players === state.players && balances === state.balances && cooldowns === state.cooldowns && dealerAddr === state.dealerAddr) return state;
    return { ...state, players, balances, cooldowns, dealerAddr, champion: null };
  }

  if (payload.type === 'pokerLeave') {
    if (state.phase !== 'lobby' || !payload._from || !state.players.some((player) => player.addr === payload._from)) return state;
    const players = state.players.filter((player) => player.addr !== payload._from);
    const dealerAddr = state.dealerAddr === payload._from ? (players[0]?.addr || '') : state.dealerAddr;
    return admitPokerWaitlist({ ...state, players, dealerAddr }, Number(payload._ts) || 0);
  }

  if (payload.type === 'pokerStart') {
    const requestedVersion = Math.floor(Number(payload.rulesVersion) || 1);
    const rulesVersion = requestedVersion >= 5 ? 5 : requestedVersion >= 4 ? 4 : requestedVersion >= 3 ? 3 : requestedVersion >= 2 ? 2 : 1;
    const currentDealer = state.dealerAddr || state.players[0]?.addr || '';
    const dealerProtocol = Number(payload.dealerVersion) >= 1;
    if (state.phase !== 'lobby' || !state.players.some((player) => player.addr === payload._from)
      || (dealerProtocol && payload._from !== currentDealer) || !payload.handId || !validDeck(payload.deck)) return state;
    const players = state.players.filter((player) => (Number(state.balances?.[player.addr]) || 0) >= 5);
    if (players.length < 2 || players.length > 4) return state;
    const handDealerAddr = dealerProtocol ? currentDealer : (payload._from || currentDealer);
    let deckIndex = 0;
    let communityCard = null;
    let turnIndex = 0;
    const initialHands = players.map(() => []);
    if (rulesVersion >= 4) {
      const dealerIndex = Math.max(0, players.findIndex((player) => player.addr === handDealerAddr));
      for (let cardRound = 0; cardRound < 4; cardRound++) {
        for (let offset = 1; offset <= players.length; offset++) {
          const playerIndex = (dealerIndex + offset) % players.length;
          initialHands[playerIndex].push(payload.deck[deckIndex++]);
        }
      }
      communityCard = payload.deck[deckIndex++] || null;
      turnIndex = (dealerIndex + 1) % players.length;
    }
    const handPlayers = players.map((player, index) => ({
      addr: player.addr,
      name: player.name,
      cards: initialHands[index],
      folded: false,
      acted: false,
    }));
    // A side-pot participant is committed to a 10-point contribution on each
    // later hand while that pot remains unclaimed. The first opt-in remains
    // optional; after that, the carry-over pot grows automatically.
    const balances = { ...(state.balances || {}) };
    const sidePots = { ...(state.sidePots || { blackPair: 0, triple: 0 }) };
    const sidePotPlayers = state.sidePotPlayers || {};
    const sidePotJoinOpen = {
      blackPair: (sidePotPlayers.blackPair || []).length < 2,
      triple: (sidePotPlayers.triple || []).length < 2,
    };
    ['blackPair', 'triple'].forEach((bet) => {
      if ((Number(sidePots[bet]) || 0) <= 0) return;
      (sidePotPlayers[bet] || []).forEach((addr) => {
        if (!players.some((player) => player.addr === addr)) return;
        const chips = Number(balances[addr]) || 0;
        if (chips < 10) return;
        balances[addr] = chips - 10;
        sidePots[bet] = (Number(sidePots[bet]) || 0) + 10;
      });
    });
    return resolveSidePotsOnDeal({
      ...state,
      balances,
      sidePots,
      sidePotJoinOpen,
      rulesVersion,
      readyPlayers: [],
      phase: rulesVersion >= 4 ? 'betting' : 'dealing',
      handId: String(payload.handId),
      handDealerAddr,
      dealerAddr: handDealerAddr,
      handPlayers,
      deck: payload.deck.slice(),
      deckIndex,
      communityCard,
      communityRevealed: false,
      bettingRound: 0,
      turnIndex,
      acted: [],
      pot: 0,
      currentBet: 0,
      minRaise: 10,
      handBets: {},
      handContributions: Object.fromEntries(players.map((player) => [player.addr, 0])),
      lastBetAction: null,
      lastHand: state.lastHand,
      lastSideAwardEvent: null,
      champion: null,
    }, payload._ts);
  }

  if (payload.type === 'pokerReady') {
    const addr = String(payload._from || '');
    const handPlayer = (state.handPlayers || []).find((player) => player.addr === addr);
    const hasActed = (state.acted || []).includes(addr);
    if (!['betting', 'dealing'].includes(state.phase) || Number(state.rulesVersion) < 4
      || (state.phase === 'dealing' && Number(state.bettingRound) > 0)
      || !state.handId || (payload.handId && payload.handId !== state.handId)
      || !handPlayer || handPlayer.folded) return state;
    const readyPlayers = new Set(Array.isArray(state.readyPlayers) ? state.readyPlayers : []);
    if (payload.active === false) {
      // In the opening round, READY also commits the mandatory five-point bet;
      // that contribution cannot be undone after the player confirms it.
      if (state.phase !== 'dealing') return state;
      if (!readyPlayers.delete(addr)) return state;
      return { ...state, readyPlayers: [...readyPlayers] };
    }
    if (readyPlayers.has(addr)) return state;

    let nextState = state;
    if (state.phase === 'betting' && state.bettingRound === 0 && !hasActed) {
      const priorSidePotPlayers = state.sidePotPlayers || {};
      const sidePotPlayers = {
        blackPair: Array.isArray(priorSidePotPlayers.blackPair) ? priorSidePotPlayers.blackPair : [],
        triple: Array.isArray(priorSidePotPlayers.triple) ? priorSidePotPlayers.triple : [],
      };
      const sideBets = [...new Set(Array.isArray(payload.sideBets) ? payload.sideBets : [])]
        .filter((bet) => ['blackPair', 'triple'].includes(bet)
          && state.sidePotJoinOpen?.[bet] === true && !sidePotPlayers[bet].includes(addr));
      const chips = Number(state.balances?.[addr]) || 0;
      const totalCost = 5 + sideBets.length * 10;
      if (chips < totalCost) return state;
      const sidePots = { ...(state.sidePots || { blackPair: 0, triple: 0 }) };
      sideBets.forEach((bet) => { sidePots[bet] = (Number(sidePots[bet]) || 0) + 10; });
      const nextSidePotPlayers = {
        blackPair: sideBets.includes('blackPair') ? [...sidePotPlayers.blackPair, addr] : sidePotPlayers.blackPair,
        triple: sideBets.includes('triple') ? [...sidePotPlayers.triple, addr] : sidePotPlayers.triple,
      };
      const acted = [...new Set([...(state.acted || []), addr])];
      const handPlayers = state.handPlayers.map((player) => player.addr === addr ? { ...player, acted: true } : player);
      const handBets = { ...(state.handBets || {}), [addr]: (Number(state.handBets?.[addr]) || 0) + 5 };
      const handContributions = { ...(state.handContributions || {}), [addr]: (Number(state.handContributions?.[addr]) || 0) + 5 };
      nextState = {
        ...state,
        balances: { ...(state.balances || {}), [addr]: chips - totalCost },
        pot: (Number(state.pot) || 0) + 5,
        currentBet: Math.max(Number(state.currentBet) || 0, handBets[addr]),
        sidePots,
        sidePotPlayers: nextSidePotPlayers,
        handBets,
        handContributions,
        lastBetAction: { addr, name: handPlayer.name, action: 'bet', amount: 5, added: 5, at: Number(payload._ts) || 0 },
        ...(sideBets.length ? { lastSideBetAction: {
          id: `${addr}:${Number(payload._ts) || 0}`,
          addr,
          name: handPlayer.name,
          bets: sideBets.slice(),
          at: Number(payload._ts) || 0,
        } } : {}),
        handPlayers,
        acted,
      };
    } else if (state.phase === 'betting' && !hasActed) {
      return state;
    }

    readyPlayers.add(addr);
    const nextReadyPlayers = [...readyPlayers];
    const active = activeHandPlayers(nextState.handPlayers || []);
    const everyoneReady = active.length > 0 && active.every((player) => readyPlayers.has(player.addr));
    const readyState = {
      ...nextState,
      readyPlayers: nextReadyPlayers,
      ...(nextState.phase === 'betting' && everyoneReady ? { phase: 'dealing' } : {}),
    };
    return everyoneReady ? resolveSidePotsOnDeal(readyState, payload._ts) : readyState;
  }

  if (payload.type === 'pokerDeal') {
    const dealerAddr = String(state.handDealerAddr || '');
    const readyPlayers = new Set(Array.isArray(state.readyPlayers) ? state.readyPlayers : []);
    if (state.phase !== 'dealing' || !state.handId || payload.handId !== state.handId
      || !dealerAddr || payload._from !== dealerAddr || !validDeck(state.deck)) return state;
    if (Number(state.rulesVersion) >= 4) {
      const playersNow = Array.isArray(state.handPlayers) ? state.handPlayers : [];
      const activePlayers = activeHandPlayers(playersNow);
      const readyPlayers = new Set(Array.isArray(state.readyPlayers) ? state.readyPlayers : []);
      const initialDeal = Number(state.bettingRound) === 0;
      if (!activePlayers.length || (initialDeal && !activePlayers.every((player) => readyPlayers.has(player.addr)))
        || !playersNow.length || state.bettingRound >= 3
        || Number(state.deckIndex) + playersNow.length > state.deck.length) return state;
      let nextDeckIndex = state.deckIndex;
      const dealerIndex = playersNow.findIndex((player) => player.addr === dealerAddr);
      if (dealerIndex < 0) return state;
      const handPlayers = playersNow.map((player) => ({ ...player, acted: false }));
      for (let offset = 1; offset <= handPlayers.length; offset++) {
        const playerIndex = (dealerIndex + offset) % handPlayers.length;
        const card = state.deck[nextDeckIndex++];
        handPlayers[playerIndex] = { ...handPlayers[playerIndex], cards: [...handPlayers[playerIndex].cards, card] };
      }
      return resolveSidePotsOnDeal({
        ...state,
        phase: 'betting',
        handPlayers,
        readyPlayers: [],
        deckIndex: nextDeckIndex,
        communityRevealed: true,
        bettingRound: state.bettingRound + 1,
        turnIndex: (dealerIndex + 1) % handPlayers.length,
        acted: [],
        handBets: {},
        currentBet: 0,
        minRaise: Math.max(1, Number(state.minRaise) || 10),
        lastBetAction: null,
        currentBet: 0,
        minRaise: Math.max(1, Number(state.minRaise) || 10),
        lastBetAction: null,
        sidePotJoinOpen: { blackPair: false, triple: false },
      }, payload._ts);
    }
    const players = Array.isArray(state.handPlayers) ? state.handPlayers : [];
    const dealerIndex = players.findIndex((player) => player.addr === dealerAddr);
    if (dealerIndex < 0 || players.length < 2) return state;
    const cardsPerPlayer = Number(state.rulesVersion) >= 3 ? 4 : Number(state.rulesVersion) >= 2 ? 3 : 4;
    const handPlayers = players.map((player) => ({ ...player, cards: [], folded: false, acted: false }));
    for (let cardRound = 0; cardRound < cardsPerPlayer; cardRound++) {
      for (let offset = 1; offset <= handPlayers.length; offset++) {
        const playerIndex = (dealerIndex + offset + handPlayers.length) % handPlayers.length;
        handPlayers[playerIndex].cards.push(state.deck[cardRound * handPlayers.length + offset - 1]);
      }
    }
    const communityIndex = handPlayers.length * cardsPerPlayer;
    return resolveSidePotsOnDeal({
      ...state,
      phase: 'betting',
      handPlayers,
      deckIndex: communityIndex + 1,
      communityCard: state.deck[communityIndex],
      communityRevealed: false,
      bettingRound: 0,
      turnIndex: 0,
      acted: [],
      pot: 0,
      handBets: {},
    }, payload._ts);
  }

  if (payload.type === 'pokerAction') {
    if (state.phase !== 'betting' || !payload._from || !state.handPlayers.length
      || (Number(state.bettingRound) < 1 && payload.action !== 'fold')) return state;
    const currentIndex = currentPokerTurnIndex(state);
    const actor = state.handPlayers.find((player) => player.addr === payload._from);
    if (!actor || actor.folded
      || (Number(state.rulesVersion) >= 5 && Number(state.bettingRound) > 0 && state.handPlayers[currentIndex]?.addr !== actor.addr)
      || (state.acted || []).includes(actor.addr)
      || (state.readyPlayers || []).includes(actor.addr)) return state;
    const action = String(payload.action || '');
    const chips = Math.max(0, Number(state.balances?.[actor.addr]) || 0);
    const oldRoundBet = Math.max(0, Number(state.handBets?.[actor.addr]) || 0);
    const oldCurrentBet = Math.max(0, Number(state.currentBet) || 0);
    let balances = state.balances || {};
    let pot = Number(state.pot) || 0;
    let handBets = { ...(state.handBets || {}) };
    let handContributions = { ...(state.handContributions || {}) };
    let handPlayers = state.handPlayers;
    let lastBetAction = null;
    let currentBet = oldCurrentBet;
    let raiseAmount = 0;

    if (action === 'fold') {
      handPlayers = state.handPlayers.map((player) => player.addr === actor.addr ? { ...player, folded: true, acted: true } : player);
      lastBetAction = { addr: actor.addr, name: actor.name, action: 'fold', amount: oldRoundBet, at: Number(payload._ts) || 0 };
    } else {
      let amountToAdd = 0;
      if (action === 'call' || action === 'pass') {
        const amountNeeded = Math.max(0, oldCurrentBet - oldRoundBet);
        if (action === 'pass' && amountNeeded > 0) return state;
        amountToAdd = Math.min(chips, amountNeeded);
      } else if (action === 'allIn' || (action === 'bet' && payload.amount === 'all')) {
        if (chips <= 0) return state;
        amountToAdd = chips;
      } else if (action === 'raise') {
        raiseAmount = Math.floor(Number(payload.raiseBy ?? payload.amount));
        if (!Number.isSafeInteger(raiseAmount) || raiseAmount < 1) return state;
        const targetBet = oldCurrentBet + raiseAmount;
        amountToAdd = targetBet - oldRoundBet;
        if (amountToAdd <= 0 || amountToAdd > chips) return state;
        currentBet = targetBet;
      } else if (action === 'bet') {
        const requested = payload.amount;
        const targetBet = Math.floor(Number(requested));
        if (!Number.isSafeInteger(targetBet) || targetBet < 1) return state;
        currentBet = Math.max(oldCurrentBet, targetBet);
        amountToAdd = Math.max(0, currentBet - oldRoundBet);
        if (amountToAdd <= 0) return state;
      } else {
        return state;
      }

      if (amountToAdd > chips) {
        if (action !== 'call' && action !== 'pass' && action !== 'allIn') return state;
        amountToAdd = chips;
      }
      if (amountToAdd > 0) {
        balances = { ...balances, [actor.addr]: chips - amountToAdd };
        pot += amountToAdd;
        handBets[actor.addr] = oldRoundBet + amountToAdd;
        handContributions[actor.addr] = (Number(handContributions[actor.addr]) || 0) + amountToAdd;
        currentBet = Math.max(currentBet, handBets[actor.addr]);
      }
      const actionLabel = action === 'call' || action === 'pass'
        ? amountToAdd ? 'call' : 'check'
        : currentBet > oldCurrentBet ? oldCurrentBet > 0 ? 'raise' : 'bet' : 'all-in';
      lastBetAction = {
        addr: actor.addr, name: actor.name, action: actionLabel,
        amount: handBets[actor.addr] || oldRoundBet,
        added: amountToAdd,
        raiseBy: actionLabel === 'raise' ? Math.max(0, currentBet - oldCurrentBet) : 0,
        at: Number(payload._ts) || 0,
      };
      handPlayers = state.handPlayers.map((player) => player.addr === actor.addr
        ? { ...player, acted: true }
        : player);
    }

    const raised = currentBet > oldCurrentBet;
    const acted = action === 'fold'
      ? [...new Set([...(state.acted || []), actor.addr])]
      : raised ? [actor.addr] : [...new Set([...(state.acted || []), actor.addr])];
    const nextState = {
      ...state, balances, pot, currentBet, handBets, handContributions,
      handPlayers, acted, lastBetAction,
    };
    const active = activeHandPlayers(handPlayers);
    if (active.length <= 1) return finishPokerHand(nextState, payload._ts, active[0]?.addr || '');

    const nextBet = Math.max(0, Number(nextState.currentBet) || 0);
    const everyoneActed = active.every((player) => {
      const balance = Math.max(0, Number(nextState.balances?.[player.addr]) || 0);
      const contributed = Math.max(0, Number(nextState.handBets?.[player.addr]) || 0);
      return balance === 0 || ((acted.includes(player.addr)) && contributed >= nextBet);
    });
    if (everyoneActed) return advanceBetting(nextState, payload._ts);
    const nextTurn = nextActiveIndex(handPlayers, currentIndex, acted, nextState.balances);
    return nextTurn < 0 ? advanceBetting(nextState, payload._ts) : { ...nextState, turnIndex: nextTurn };
  }

  return state;
}

function cardLabel(card) {
  if (!card) return '·';
  return `${RANK_LABELS[card.rank] || card.rank}${SUIT_GLYPHS[card.suit] || ''}`;
}

function PlayingCard({ card, hidden = false, small = false }) {
  if (hidden || !card) return html`<span class=${`poker-card-face poker-card-back ${small ? 'is-small' : ''}`} aria-label="Carta oculta">◆</span>`;
  const red = card.suit === 'hearts' || card.suit === 'diamonds';
  return html`<span class=${`poker-card-face ${red ? 'is-red' : ''} ${small ? 'is-small' : ''}`} aria-label=${cardLabel(card)}><b>${RANK_LABELS[card.rank] || card.rank}</b><strong>${SUIT_GLYPHS[card.suit]}</strong></span>`;
}

function makeHandId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

export function PokerRoom({ state, addr, name, solo = false, spectator = false, roomId = POKER_ROOM_ID, roomPlayers = [], globalLeaders = [], nameStyleFor = () => ({}), onOpenProfile = () => {}, onAction }) {
  const [localState, dispatchLocal] = useReducer(pokerReducer, addr, readSoloPokerState);
  const [selectedSideBets, setSelectedSideBets] = useState([]);
  const [raiseMode, setRaiseMode] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [resultNotice, setResultNotice] = useState(null);
  const [betNotice, setBetNotice] = useState(null);
  const [sideAwardNotice, setSideAwardNotice] = useState(null);
  const [globalLeaderboardOpen, setGlobalLeaderboardOpen] = useState(false);
  const [roomListOpen, setRoomListOpen] = useState(false);
  const seenHandRef = useRef('');
  const seenBetNoticeRef = useRef('');
  const seenSideAwardRef = useRef('');
  const betNoticeInitializedRef = useRef(false);
  const autoStartSignatureRef = useRef('');
  const autoStartPendingRef = useRef('');
  const activeNotice = resultNotice;
  const sideAwardNotices = (activeNotice?.awards || []).filter((award) => award.type === 'side');
  const handAwardNotices = (activeNotice?.awards || []).filter((award) => award.type !== 'side');
  const game = solo ? localState : state;
  const betNoticeSummary = !betNotice ? '' : betNotice.action === 'raise'
    ? `subió +${Math.max(0, Number(betNotice.raiseBy) || Number(betNotice.added) || 0)} puntos. Apuesta total: ${Math.max(0, Number(betNotice.amount) || 0)} puntos.`
    : `apostó ${Math.max(0, Number(betNotice.added) || Number(betNotice.amount) || 0)} puntos.`;
  const me = addr || '';
  const winnerNameStyle = (playerAddr) => {
    const profileStyle = nameStyleFor(playerAddr) || {};
    return {
      ...profileStyle,
      '--poker-winner-color': profileStyle.color || 'var(--color-trivia-accent)',
      position: 'relative',
      display: 'inline-block',
    };
  };
  const profileButton = (player, suffix = '') => html`<button type="button" class="profile-link" style=${nameStyleFor(player.addr)} title=${`Ver perfil de ${player.name || 'Jugador'}`} onClick=${() => onOpenProfile(player.addr, player.name || 'Jugador')}>${player.name || 'Jugador'}${suffix}</button>`;

  useEffect(() => {
    if (!solo) return;
    try {
      window.localStorage.setItem(`${SOLO_POKER_STORAGE_KEY}:${encodeURIComponent(String(me || 'guest'))}`, JSON.stringify(localState));
    } catch { /* Local practice remains playable if storage is unavailable. */ }
  }, [solo, me, localState]);

  useEffect(() => {
    if (!solo || !me) return;
    dispatchLocal({ type: 'pokerJoin', roomId: POKER_ROOM_ID, name: name || 'Jugador', _from: me, _ts: Date.now() });
    dispatchLocal({ type: 'pokerJoin', roomId: POKER_ROOM_ID, name: 'Máquina', _from: BOT_ADDR, _ts: Date.now() + 1 });
  }, [solo, me]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const action = game.lastBetAction;
    const noticeId = action
      ? `${action.addr || ''}:${Number(action.at) || 0}:${action.action || ''}:${Number(action.added) || 0}:${Number(action.amount) || 0}`
      : '';
    if (!betNoticeInitializedRef.current) {
      betNoticeInitializedRef.current = true;
      seenBetNoticeRef.current = noticeId;
      return undefined;
    }
    if (!noticeId || noticeId === seenBetNoticeRef.current) return undefined;
    seenBetNoticeRef.current = noticeId;
    const isMandatoryOpeningBet = Number(game.bettingRound) === 0
      && action.action === 'bet'
      && Number(action.amount) === 5
      && Number(action.added) === 5;
    if (isMandatoryOpeningBet || !['bet', 'raise', 'all-in'].includes(action.action)) return undefined;
    setBetNotice({ ...action, id: noticeId });
    return undefined;
  }, [game.bettingRound, game.lastBetAction?.addr, game.lastBetAction?.at, game.lastBetAction?.action,
    game.lastBetAction?.added, game.lastBetAction?.amount]);

  useEffect(() => {
    const event = game.lastSideAwardEvent;
    if (!event?.id || seenSideAwardRef.current === event.id) return undefined;
    seenSideAwardRef.current = event.id;
    const age = Date.now() - (Number(event.at) || 0);
    if (age < 0 || age > 10_000) return undefined;
    setSideAwardNotice(event);
    const timer = window.setTimeout(() => {
      setSideAwardNotice((current) => current?.id === event.id ? null : current);
    }, Math.max(0, 10_000 - age));
    return () => window.clearTimeout(timer);
  }, [game.lastSideAwardEvent?.id]);

  useEffect(() => {
    if (!betNotice) return undefined;
    const timer = window.setTimeout(() => setBetNotice(null), 3_500);
    return () => window.clearTimeout(timer);
  }, [betNotice?.id]);

  useEffect(() => {
    if (!betNotice) return;
    const activePlayers = (game.handPlayers || []).filter((player) => !player.folded);
    const acted = new Set(Array.isArray(game.acted) ? game.acted : []);
    const currentBet = Math.max(Number(game.currentBet) || 0,
      ...Object.values(game.handBets || {}).map((value) => Number(value) || 0));
    const allResponded = game.phase !== 'betting' || activePlayers.length <= 1
      || activePlayers.every((player) => {
        const balance = Math.max(0, Number(game.balances?.[player.addr]) || 0);
        const contribution = Math.max(0, Number(game.handBets?.[player.addr]) || 0);
        return balance === 0 || (acted.has(player.addr) && contribution >= currentBet);
      });
    if (allResponded) setBetNotice(null);
  }, [betNotice?.id, game.phase, game.handId, game.bettingRound, game.currentBet,
    game.handBets, game.acted, game.balances, game.handPlayers]);

  useEffect(() => {
    const lastHand = game.lastHand;
    const handId = String(lastHand?.handId || '');
    if (!handId || handId === seenHandRef.current) return;
    seenHandRef.current = handId;
    const completedAt = Number(lastHand.completedAt) || 0;
    const age = Date.now() - completedAt;
    // A replayed old hand is a fact, not a fresh pop-up notification.
    if (!completedAt || age < 0 || age >= 20_000) return;
    const mainAwards = (Array.isArray(lastHand.winnerAwards) ? lastHand.winnerAwards : []).map((award) => ({
      ...award,
      type: 'hand',
      name: String(award.name || 'Jugador'),
      handName: String(award.handName || lastHand.handName || 'Mano ganada'),
      prize: Math.max(0, Number(award.prize) || 0),
    }));
    const sideAwards = (Array.isArray(lastHand.sideAwards) ? lastHand.sideAwards : []).map((award) => ({
      ...award,
      type: 'side',
      name: String(award.name || 'Jugador'),
      handName: String(award.handName || 'Apuesta extra'),
      prize: Math.max(0, Number(award.prize) || 0),
    }));
    let awards = [...mainAwards, ...sideAwards];
    if (!awards.length) {
      awards = (Array.isArray(lastHand.winners) ? lastHand.winners : []).map((winner) => ({
        ...winner,
        type: 'hand',
        name: String(winner.name || 'Jugador'),
        handName: String(lastHand.handName || 'Mano ganada'),
        prize: 0,
      }));
    }
    setResultNotice({
      handId,
      handName: String(lastHand.handName || 'Resultado de la mano'),
      awards,
      cardsByPlayer: Array.isArray(lastHand.cardsByPlayer) ? lastHand.cardsByPlayer : [],
      communityCard: lastHand.communityCard || null,
      completedAt,
      pot: Math.max(0, Number(lastHand.pot) || 0),
    });
    const timer = window.setTimeout(() => setResultNotice((current) => current?.handId === handId ? null : current), Math.max(0, 20_000 - age));
    return () => window.clearTimeout(timer);
  }, [game.lastHand?.handId]);

  useEffect(() => {
    const awarded = game.lastHand?.sideAwarded || {};
    if (Number(awarded.blackPair) > 0) {
      setSelectedSideBets((items) => items.filter((item) => item !== 'blackPair'));
    }
    if (Number(awarded.triple) > 0) {
      setSelectedSideBets((items) => items.filter((item) => item !== 'triple'));
    }
  }, [game.lastHand?.handId]);

  useEffect(() => {
    const blackPairAvailable = game.sidePotJoinOpen?.blackPair === true
      || (Array.isArray(game.sidePotPlayers?.blackPair) && game.sidePotPlayers.blackPair.includes(me));
    const tripleAvailable = game.sidePotJoinOpen?.triple === true
      || (Array.isArray(game.sidePotPlayers?.triple) && game.sidePotPlayers.triple.includes(me));
    setSelectedSideBets((items) => items.filter((item) => item === 'blackPair'
      ? blackPairAvailable : item === 'triple' && tripleAvailable));
  }, [game.sidePotJoinOpen, game.sidePotPlayers, me]);

  useEffect(() => {
    if (!solo || game.phase !== 'betting' || game.handPlayers[game.turnIndex]?.addr !== BOT_ADDR) return undefined;
    const timer = window.setTimeout(() => {
      const round = game.bettingRound;
      const chips = Number(game.balances?.[BOT_ADDR]) || 0;
      let action;
      if (round === 0) action = chips >= 5 ? { action: 'bet', amount: 5 } : { action: 'fold' };
      else if (chips < 10 || (game.handId.length + round) % 4 === 0) action = { action: 'pass' };
      else action = { action: 'bet', amount: chips >= 25 && round % 2 ? 25 : 10 };
      dispatchLocal({ type: 'pokerAction', roomId: POKER_ROOM_ID, ...action, _from: BOT_ADDR, _ts: Date.now() });
    }, 650);
    return () => window.clearTimeout(timer);
  }, [solo, game.phase, game.handId, game.turnIndex, game.bettingRound, game.balances, game.handPlayers]);

  function act(payload) {
    if (solo) dispatchLocal({ ...payload, roomId: POKER_ROOM_ID, _from: me, _ts: Date.now() });
    else onAction?.({ ...payload, roomId });
  }

  function requestTurn() { act({ type: queuedForTurn ? 'pokerQueueLeave' : 'pokerQueueJoin', name }); }
  function leave() { act({ type: 'pokerLeave' }); }
  function startHand() {
    if (!canStart) return;
    act({ type: 'pokerStart', dealerVersion: 1, rulesVersion: 5, handId: makeHandId(), deck: shufflePokerDeck() });
  }

  function dealCards() {
    if (!canDeal || !game.handId) return;
    act({ type: 'pokerDeal', handId: game.handId });
  }
  function takeAction(action, amount) {
    setRaiseMode(false);
    act({
      type: 'pokerAction', action,
      ...(action === 'raise' ? { raiseBy: amount } : amount == null ? {} : { amount }),
      sideBets: action === 'bet' ? selectedSideBets : [],
    });
  }

  const seated = game.players.some((player) => player.addr === me);
  const turnQueue = Array.isArray(game.turnQueue) ? game.turnQueue : [];
  const queuedForTurn = turnQueue.some((player) => player.addr === me);
  const full = game.players.length >= 4;
  const cooldown = Number(game.cooldowns?.[me]) || 0;
  const coolingDown = cooldown > now;
  const current = game.phase === 'betting' ? game.handPlayers[currentPokerTurnIndex(game)] : null;
  useEffect(() => { setRaiseMode(false); }, [game.handId, game.bettingRound, game.currentBet, game.turnIndex]);
  const displayHandPlayers = game.handPlayers
    .map((player, seatIndex) => ({ player, seatIndex }))
    .sort((a, b) => Number(a.player.addr === me) - Number(b.player.addr === me) || a.seatIndex - b.seatIndex);
  const myHand = game.handPlayers.find((player) => player.addr === me);
  const readyAddresses = new Set(Array.isArray(game.readyPlayers) ? game.readyPlayers : []);
  const activeHandPlayersNow = game.handPlayers.filter((player) => !player.folded);
  const allHandPlayersReady = activeHandPlayersNow.length > 0
    && activeHandPlayersNow.every((player) => readyAddresses.has(player.addr));
  const isHandReady = readyAddresses.has(me);
  const currentBet = Math.max(Number(game.currentBet) || 0, ...Object.values(game.handBets || {}).map((value) => Number(value) || 0));
  const myRoundBet = Math.max(0, Number(game.handBets?.[me]) || 0);
  const amountToCall = Math.max(0, currentBet - myRoundBet);
  const initialSideBetCost = [...new Set(selectedSideBets)].filter((bet) => (
    ['blackPair', 'triple'].includes(bet)
    && game.sidePotJoinOpen?.[bet] === true
    && !(game.sidePotPlayers?.[bet] || []).includes(me)
  )).length * 10;
  const initialReadyCanPay = (Number(game.balances?.[me]) || 0) >= 5 + initialSideBetCost;
  const orderedTurns = Number(game.rulesVersion) >= 5;
  const canSetHandReady = Number(game.rulesVersion) >= 4
    && game.phase === 'betting' && Number(game.bettingRound) === 0
    && !!myHand && !myHand.folded
    && ((game.acted || []).includes(me) || initialReadyCanPay);
  const myTurn = game.phase === 'betting' && !!myHand && !myHand.folded
    && (!orderedTurns || current?.addr === me) && !(game.acted || []).includes(me) && (!spectator || seated);
  const dealerAddr = game.dealerAddr || game.players[0]?.addr || '';
  const displayedDealerAddr = game.handDealerAddr || dealerAddr;
  const displayedDealer = game.players.find((player) => player.addr === displayedDealerAddr)
    || game.handPlayers.find((player) => player.addr === displayedDealerAddr);
  const isDealer = me === dealerAddr;
  const canStart = game.phase === 'lobby' && seated && isDealer && (!spectator || seated)
    && game.players.filter((player) => (Number(game.balances?.[player.addr]) || 0) >= 5).length >= 2;
  const canDeal = game.phase === 'dealing' && me === game.handDealerAddr && seated
    && (Number(game.rulesVersion) < 4 || Number(game.bettingRound) > 0 || allHandPlayersReady);
  const showDealControl = game.phase === 'dealing' && me === game.handDealerAddr && seated;
  const renderReadyButton = () => Number(game.rulesVersion) >= 4
    && game.phase === 'betting' && Number(game.bettingRound) === 0
    && myHand && !myHand.folded ? html`
    <button type="button" class=${`poker-ready-button ${isHandReady ? 'is-ready' : ''}`}
      aria-pressed=${isHandReady} disabled=${!canSetHandReady || isHandReady}
      title=${canSetHandReady ? isHandReady ? 'Ya confirmaste la apuesta inicial y estás listo.' : 'Confirma la apuesta inicial de 5 puntos y las apuestas extra seleccionadas.' : 'Necesitas al menos 5 puntos más las apuestas extra seleccionadas para iniciar.'}
      onClick=${() => act({ type: 'pokerReady', active: true, sideBets: selectedSideBets, handId: game.handId })}>${isHandReady ? '✓ LISTO' : 'INICIAR'}</button>
  ` : null;

  // The lobby no longer has a separate deal/start control. Once two or more
  // eligible players are seated, the current dealer starts the hand for the room.
  useEffect(() => {
    if (!canStart) {
      autoStartPendingRef.current = '';
      return undefined;
    }
    const eligible = game.players.filter((player) => (Number(game.balances?.[player.addr]) || 0) >= 5);
    const signature = `${roomId}:${dealerAddr}:${eligible.map((player) => player.addr).join('|')}:${game.lastHand?.handId || 'first-hand'}`;
    if (autoStartSignatureRef.current === signature || autoStartPendingRef.current === signature) return undefined;
    autoStartPendingRef.current = signature;
    const timer = window.setTimeout(() => {
      autoStartPendingRef.current = '';
      if (!canStart || game.phase !== 'lobby') return;
      autoStartSignatureRef.current = signature;
      startHand();
    }, 5000);
    return () => {
      window.clearTimeout(timer);
      if (autoStartPendingRef.current === signature) autoStartPendingRef.current = '';
    };
  }, [canStart, roomId, dealerAddr, game.phase, game.players, game.balances, game.lastHand?.handId]);
  const blackPairMembers = Array.isArray(game.sidePotPlayers?.blackPair) ? game.sidePotPlayers.blackPair : [];
  const tripleMembers = Array.isArray(game.sidePotPlayers?.triple) ? game.sidePotPlayers.triple : [];
  const sideBetPlayers = (addresses) => [...new Set(addresses)].map((playerAddr) => (
    game.handPlayers.find((player) => player.addr === playerAddr)
    || game.players.find((player) => player.addr === playerAddr)
    || { addr: playerAddr, name: 'Jugador' }
  ));
  const blackPairBetPlayers = sideBetPlayers(blackPairMembers);
  const tripleBetPlayers = sideBetPlayers(tripleMembers);
  const sidePotJoinOpen = game.sidePotJoinOpen || {};
  const canJoinBlackPair = sidePotJoinOpen.blackPair === true || blackPairMembers.includes(me);
  const canJoinTriple = sidePotJoinOpen.triple === true || tripleMembers.includes(me);
  const automaticSideBets = [
    ...(Number(game.sidePots?.blackPair) > 0 && blackPairMembers.includes(me) ? ['blackPair'] : []),
    ...(Number(game.sidePots?.triple) > 0 && tripleMembers.includes(me) ? ['triple'] : []),
  ];
  const newSideBets = [...new Set(selectedSideBets)].filter((bet) => (
    bet === 'blackPair' ? canJoinBlackPair && !automaticSideBets.includes('blackPair')
      : bet === 'triple' && canJoinTriple && !automaticSideBets.includes('triple')
  ));
  const newSideBetCost = newSideBets.length * 10;
  const totalBettingRounds = Number(game.rulesVersion) >= 3 ? 4 : Number(game.rulesVersion) >= 2 ? 5 : 4;
  const roundLabel = game.bettingRound === 0 ? 'Apuesta inicial · 5 puntos' : `Apuesta ${game.bettingRound + 1} de ${totalBettingRounds}`;
  const openingBet = game.bettingRound === 0;
  const availableChips = Number(game.balances?.[me]) || 0;

  return html`<section class="question-card poker-card" aria-live="polite">
    <header class="poker-heading">
      <div><span class="poker-kicker">PÓKER · ${solo ? 'SOLO VS MÁQUINA' : spectator && !seated ? 'ESPECTADOR' : '2 A 4 JUGADORES'}</span><strong>${game.phase === 'betting' ? roundLabel : 'Mesa de juego'}</strong></div>
      <div class="poker-heading-actions">
        ${!solo && html`<div class="poker-room-roster">
          <button type="button" class="leaderboard-toggle poker-room-toggle" aria-expanded=${roomListOpen} aria-controls="poker-room-list" onClick=${() => setRoomListOpen((open) => !open)}><span>EN SALA</span><strong>${roomPlayers.length}</strong></button>
          <section class="leaderboard-popover poker-room-popover" id="poker-room-list" role="region" aria-label="Personas presentes en la sala de Póker" hidden=${!roomListOpen}>
            <div class="score-heading"><span>EN SALA · PÓKER</span><span class="score-heading-icon">♟</span></div>
            <div class="score-list">${roomPlayers.length ? roomPlayers.map((player, index) => html`<div class="score-row room-player-row" key=${player.addr}><span class="rank-number">${index + 1}</span><span class="score-name">${profileButton(player, player.addr === me ? ' · tú' : '')}</span></div>`) : html`<div class="empty-score">Aún no hay personas presentes en esta sala.</div>`}</div>
          </section>
        </div>`}
        <div class="poker-heading-stats"><span>EN MESA <b>${game.players.length}/4</b></span>${turnQueue.length > 0 && html`<span>EN ESPERA <b>${turnQueue.length}</b></span>`}${game.phase === 'betting' && html`<span>BOTE <b>${game.pot}</b></span>`}${solo && html`<span>PUNTOS LOCALES <b>${Number(game.scores?.[me]?.points) || 0}</b></span>`}</div>
        ${!solo && html`<button type="button" class="poker-global-toggle" aria-expanded=${globalLeaderboardOpen} aria-controls="poker-global-leaderboard" onClick=${() => setGlobalLeaderboardOpen((open) => !open)}>TOP 10 PUNTOS</button>`}
      </div>
    </header>

    ${game.phase === 'lobby' ? html`
      <div class="poker-lobby">
        <div class="poker-lobby-intro"><strong>Mesa de 2 a 4 jugadores · 500 puntos iniciales</strong><span>Se puede iniciar con 2, 3 o 4 jugadores. La primera apuesta es obligatoriamente de 5; luego: 10, 25, 50, 100 o todo.</span></div>
        <div class="poker-player-list">
          ${game.players.length ? game.players.map((player, index) => html`
            <div class="poker-player-row" key=${player.addr}>
              <b>${index + 1}</b><span>${profileButton(player, player.addr === me ? ' · tú' : '')}</span><strong>${Number(game.balances?.[player.addr]) || 0} pts</strong>
            </div>
          `) : html`<div class="poker-empty">Aún no hay jugadores sentados.</div>`}
        </div>
        ${turnQueue.length > 0 && html`<div class="poker-turn-queue" aria-label="Cola para pedir turno"><strong>PRÓXIMOS TURNOS · ${turnQueue.length}</strong><div>${turnQueue.map((player, index) => html`<span key=${player.addr}>${index + 1}. ${profileButton(player, player.addr === me ? ' · tú' : '')}</span>`)}</div></div>`}
        <div class="poker-lobby-actions">
          ${!seated && html`<button type="button" class="poker-primary poker-turn-button" disabled=${coolingDown && !queuedForTurn} onClick=${requestTurn}>${queuedForTurn ? 'CANCELAR TURNO' : coolingDown ? `ESPERA ${Math.ceil((cooldown - now) / 60000)} MIN` : 'PEDIR TURNO'}</button>`}
          ${seated && html`<button type="button" class="poker-secondary" onClick=${leave}>SALIR DE LA MESA</button>`}

        </div>
        ${canStart && html`<span class="poker-notice">La mesa iniciará automáticamente en unos segundos; pueden sentarse hasta cuatro jugadores.</span>`}
        ${game.players.length >= 2 && !canStart && html`<span class="poker-notice">${!isDealer ? `Reparte ${displayedDealer?.name || 'el jugador indicado'}; el turno de reparto rota entre los jugadores.` : !game.lastHand ? 'La mesa ya tiene jugadores; espera a que termine de actualizarse el turno para repartir.' : 'La mesa necesita al menos dos jugadores con 5 puntos para repartir.'}</span>`}
        ${coolingDown && !spectator && html`<span class="poker-notice">Ganaste la insignia de oro: debes salir de la mesa. Podrás volver en ${Math.ceil((cooldown - now) / 60000)} min.</span>`}
        ${!seated && (!coolingDown || spectator) && html`<span class="poker-notice">${spectator ? 'Estás mirando la mesa como espectador.' : game.phase === 'lobby' ? full ? 'La mesa está completa; puedes mirar la partida.' : 'Únete para jugar o quédate mirando la mesa.' : ''}</span>`}
        ${game.lastHand && html`
          <div class="poker-last-hand-summary">
            <div class="poker-last-result"><strong>Última mano · ${game.lastHand.handName}</strong><span>${game.lastHand.winners.map((winner) => winner.name).join(' · ') || 'Sin ganador'} · bote ${game.lastHand.pot} pts</span>
              ${(game.lastHand.sideAwarded.blackPair || game.lastHand.sideAwarded.triple) ? html`<small>Apuestas extra pagadas: par negro ${game.lastHand.sideAwarded.blackPair} · tripleta ${game.lastHand.sideAwarded.triple}</small>` : null}
              ${(game.lastHand.sideCarry.blackPair || game.lastHand.sideCarry.triple) ? html`<small>Botes extra acumulados: par negro ${game.lastHand.sideCarry.blackPair} · tripleta ${game.lastHand.sideCarry.triple}</small>` : null}
            </div>
            ${game.lastHand.communityCard && html`<div class="poker-last-community"><strong>CARTA COMÚN</strong><${PlayingCard} card=${game.lastHand.communityCard} small=${true} /></div>`}
            <div class=${`poker-last-reveal poker-hand-list-${(game.lastHand.cardsByPlayer || []).length}`} aria-label="Cartas reveladas al terminar la mano">
              ${(game.lastHand.cardsByPlayer || []).map((player, index) => html`
                <div class="poker-hand-row" key=${player.addr}>
                  <div class="poker-hand-name"><b>${index + 1}</b><span>${profileButton(player)}</span></div>
                  <div class="poker-cards" aria-label=${`Cartas reveladas de ${player.name || 'Jugador'}`}>
                    ${(player.cards || []).map((card, cardIndex) => html`<${PlayingCard} card=${card} small=${true} key=${`${player.addr}-${cardIndex}-${card.rank}-${card.suit}`} />`)}
                  </div>
                </div>
              `)}
            </div>
          </div>
        `}
      </div>
    ` : html`
      <div class="poker-table">
        <div class="poker-table-top">
          <div class="poker-pot">BOTE PRINCIPAL <strong>${game.pot}</strong> pts</div>
          <div class="poker-community"><span>CARTA COMÚN</span><${PlayingCard} card=${game.communityCard} hidden=${!game.communityRevealed} /></div>
        </div>
        <div class=${`poker-hand-list poker-hand-list-${game.handPlayers.length}`}>
          ${displayHandPlayers.map(({ player, seatIndex }) => {
            const own = player.addr === me;
            const revealAll = game.phase === 'lobby' && !!game.lastHand?.handId;
            const previewCardCount = Number(game.rulesVersion) >= 3 ? 4 : Number(game.rulesVersion) >= 2 ? 3 : 4;
            const exposedCardIndex = Number(game.rulesVersion) === 2 ? 2 : 3;
            const roundBet = Math.max(0, Number(game.handBets?.[player.addr]) || 0);
            const displayCards = player.cards
              .map((card, cardIndex) => ({ card, cardIndex }))
              .sort((a, b) => Number(b.cardIndex === exposedCardIndex) - Number(a.cardIndex === exposedCardIndex));
            return html`<div class=${`poker-hand-row ${own ? 'is-self' : ''} ${player.folded ? 'is-folded' : ''} ${current?.addr === player.addr ? 'is-turn' : ''}`} key=${player.addr}>
              <div class="poker-hand-name"><b>${seatIndex + 1}</b><span>${profileButton(player, `${own ? ' · tú' : ''}${player.folded ? ' · ABANDONÓ' : ''}`)}</span><small class="poker-hand-contribution" title=${roundBet ? `Apostó ${roundBet} puntos en esta ronda` : 'Aún no ha apostado en esta ronda'} aria-label=${roundBet ? `Apostó ${roundBet} puntos en esta ronda` : 'Aún no ha apostado en esta ronda'}>${roundBet ? `AP ${roundBet}` : ''}</small><strong>${Number(game.balances?.[player.addr]) || 0}</strong></div>
              <div class="poker-cards" aria-label=${`Cartas de ${player.name}`}>
                ${game.phase === 'dealing' && Number(game.rulesVersion) < 4
                  ? Array.from({ length: previewCardCount }, (_, cardIndex) => html`<${PlayingCard} card=${null} small=${true} hidden=${true} key=${`preview-${player.addr}-${cardIndex}`} />`)
                  : html`
                    ${displayCards.map(({ card, cardIndex }) => html`<${PlayingCard} card=${card} small=${true} hidden=${!own && !revealAll && cardIndex !== exposedCardIndex} key=${`${card.rank}-${card.suit}`} />`)}
                    ${game.phase === 'dealing' && html`<${PlayingCard} card=${null} small=${true} hidden=${true} key=${`preview-next-${player.addr}`} />`}
                  `}
              </div>
            </div>`;
          })}
        </div>
        ${game.phase === 'dealing' && Number(game.rulesVersion) >= 4 ? html`
          <div class="poker-action-area poker-dealing-area poker-ready-deal-area">
            <div class=${`poker-turn-status ${me === game.handDealerAddr ? '' : 'poker-deal-wait-status'}`} role="status">${me === game.handDealerAddr ? `Tu turno para repartir las cartas restantes · ronda ${game.bettingRound + 1}.` : `Esperando a ${displayedDealer?.name || 'quien reparte'} para repartir las cartas restantes.`}</div>
            <button type="button" class="poker-primary poker-deal-placeholder poker-deal-placeholder-5" disabled>APOSTAR 5</button>
            <button type="button" class="poker-primary poker-deal-placeholder poker-deal-placeholder-10" disabled>10</button>
            <button type="button" class="poker-primary poker-deal-placeholder poker-deal-placeholder-25" disabled>25</button>
            <button type="button" class="poker-primary poker-deal-placeholder poker-deal-placeholder-50" disabled>50</button>
            <button type="button" class="poker-primary poker-bet-100 poker-deal-placeholder" disabled>100</button>
            <button type="button" class="poker-primary poker-all-in-button poker-deal-placeholder" disabled>TODO</button>
            ${renderReadyButton()}
            ${showDealControl && html`
              <button type="button" class="poker-deal-action" aria-label="Repartir cartas restantes a los jugadores" title=${allHandPlayersReady ? 'Repartir una carta más a cada jugador' : 'Espera a que todos los jugadores activos marquen INICIAR'} disabled=${!canDeal} onClick=${dealCards}>
                <span class="poker-deal-card-stack" aria-hidden="true"><${PlayingCard} card=${null} small=${true} hidden=${true} /><${PlayingCard} card=${null} small=${true} hidden=${true} /></span>
                <strong>REPARTIR CARTAS</strong>
              </button>
            `}
            <div class="poker-waiting">${me === game.handDealerAddr ? 'Reparte una carta a cada jugador para abrir la siguiente ronda de apuestas.' : 'El repartidor distribuirá una carta a cada jugador para abrir la siguiente ronda de apuestas.'}</div>
          </div>
        ` : game.phase === 'dealing' ? html`
          <div class="poker-action-area poker-dealing-area">
            <div class="poker-turn-status" role="status">${me === game.handDealerAddr ? 'Tu turno para repartir las cartas.' : `Reparte ${displayedDealer?.name || 'el jugador indicado'}.`}</div>
            ${seated && me === game.handDealerAddr && html`<button type="button" class="poker-deal-action" aria-label="Repartir las cartas" title="Repartir las cartas a los jugadores" onClick=${dealCards}>
              <span class="poker-deal-card-stack" aria-hidden="true"><${PlayingCard} card=${null} small=${true} hidden=${true} /><${PlayingCard} card=${null} small=${true} hidden=${true} /></span>
              <strong>REPARTIR CARTAS</strong>
            </button>`}
            <div class="poker-waiting">Las cartas aparecerán en la mesa al confirmar el reparto.</div>
          </div>
        ` : game.phase === 'betting' ? html`
          <div class="poker-action-area">
            <div class="poker-turn-status" role="status">${game.lastBetAction ? `${game.lastBetAction.name || 'Un jugador'} ${game.lastBetAction.action === 'raise' ? `subió ${game.lastBetAction.raiseBy || game.lastBetAction.added} (total ${game.lastBetAction.amount})` : game.lastBetAction.action === 'call' ? `igualó ${game.lastBetAction.added}` : game.lastBetAction.action === 'check' ? 'pasó' : game.lastBetAction.action === 'fold' ? 'se retiró' : `apostó ${game.lastBetAction.added}`} · apuesta actual ${currentBet}` : currentBet > 0 ? `Apuesta actual: ${currentBet} puntos${amountToCall > 0 && myTurn ? ` · te faltan ${amountToCall} para igualar` : ''}` : myTurn ? 'Tu turno de apuesta.' : current ? `Esperando la acción de ${current.name}` : 'Cerrando la mano…'}</div>
            <div class="poker-shared-actions">
              <div class="poker-side-options-slot">
                <div class="poker-side-options">
                  <label><input type="checkbox" checked=${automaticSideBets.includes('blackPair') || selectedSideBets.includes('blackPair')} disabled=${game.phase !== 'betting' || Number(game.bettingRound) !== 0 || !myHand || myHand.folded || isHandReady || automaticSideBets.includes('blackPair') || !canJoinBlackPair || (Number(game.balances?.[me]) || 0) < 15} onChange=${(event) => setSelectedSideBets((items) => event.currentTarget.checked ? [...new Set([...items, 'blackPair'])] : items.filter((item) => item !== 'blackPair'))} /> Par negro +10 · bote ${Number(game.sidePots?.blackPair) || 0}</label>
                  <label title="Tripleta: tres cartas consecutivas del mismo palo, por ejemplo 8-9-10 de corazones o As-2-3 de tréboles."><input type="checkbox" checked=${automaticSideBets.includes('triple') || selectedSideBets.includes('triple')} disabled=${game.phase !== 'betting' || Number(game.bettingRound) !== 0 || !myHand || myHand.folded || isHandReady || automaticSideBets.includes('triple') || !canJoinTriple || (Number(game.balances?.[me]) || 0) < 15} onChange=${(event) => setSelectedSideBets((items) => event.currentTarget.checked ? [...new Set([...items, 'triple'])] : items.filter((item) => item !== 'triple'))} /> Tripleta +10 · bote ${Number(game.sidePots?.triple) || 0}</label>
                </div>
              </div>
              <div class="poker-action-buttons ${openingBet ? 'poker-opening-actions' : 'poker-round-actions'}">
                ${openingBet ? html`
                  ${renderReadyButton()}
                  <button type="button" class="poker-fold poker-retire-button" disabled=${!myTurn} onClick=${() => takeAction('fold')}>RETIRO</button>
                  ${seated && html`<button type="button" class="poker-fold poker-table-leave" aria-label="Dejar mesa" title="Dejar mesa" onClick=${() => act({ type: 'pokerAbandon' })}>DEJAR MESA</button>`}
                ` : html`
                  <button type="button" class="poker-primary poker-call-button" disabled=${!myTurn || availableChips <= 0} onClick=${() => takeAction('call')}>${amountToCall > 0 ? `IR ${amountToCall}` : 'CHECK'}</button>
                  ${BET_OPTIONS.map((amount) => {
                    const amountMatchesCall = amountToCall > 0 && amount === amountToCall;
                    const canUseAmount = raiseMode
                      ? availableChips >= amountToCall + amount
                      : amountToCall > 0
                        ? amountMatchesCall && availableChips >= amountToCall
                        : availableChips >= amount;
                    const amountTitle = raiseMode
                      ? `Subir ${amount} puntos${amountToCall > 0 ? ` además de igualar ${amountToCall}` : ''}`
                      : amountToCall > 0
                        ? amountMatchesCall ? `Igualar la apuesta de ${amount} puntos` : `Para igualar, debes pagar ${amountToCall} puntos`
                        : `Apostar ${amount} puntos`;
                    return html`<button type="button" class=${`poker-primary poker-raise-option poker-raise-option-${amount}`} disabled=${!myTurn || !canUseAmount} title=${amountTitle} onClick=${() => {
                      if (raiseMode) takeAction('raise', amount);
                      else if (amountToCall > 0) { if (amountMatchesCall) takeAction('call'); }
                      else takeAction('bet', amount);
                    }} key=${amount}>${amount}</button>`;
                  })}
                  <button type="button" class="poker-primary poker-custom-raise-button" aria-label=${raiseMode ? 'Cancelar modo de subida' : 'Activar modo de subida'} aria-pressed=${raiseMode} disabled=${!myTurn} title=${raiseMode ? 'Modo de subida activo: elige una cantidad para subir' : 'Activa para que la cantidad elegida suba la apuesta'} onClick=${() => setRaiseMode((active) => !active)}>+</button>
                  <button type="button" class="poker-primary poker-all-in-button" disabled=${!myTurn || availableChips <= 0} onClick=${() => act({ type: 'pokerAction', action: 'allIn' })}>TODO</button>
                  <button type="button" class="poker-fold poker-check-button" disabled=${true}>CHECK</button>
                  <button type="button" class="poker-fold poker-retire-button" disabled=${!myTurn} onClick=${() => takeAction('fold')}>RETIRO</button>
                  ${seated && html`<button type="button" class="poker-fold poker-table-leave" aria-label="Dejar mesa" title="Dejar mesa" onClick=${() => act({ type: 'pokerAbandon' })}>DEJAR MESA</button>`}
                `}
              </div>
              ${!myTurn && seated && myHand && !myHand.folded && html`<div class="poker-waiting">Tu acción ya quedó registrada. Espera a que los demás jugadores terminen esta ronda.</div>`}
              ${!seated && html`<div class="poker-waiting">Estás mirando la mano como espectador.<button type="button" class="poker-primary poker-turn-button" disabled=${coolingDown && !queuedForTurn} onClick=${requestTurn}>${queuedForTurn ? 'CANCELAR TURNO' : coolingDown ? `ESPERA ${Math.ceil((cooldown - now) / 60000)} MIN` : 'PEDIR TURNO'}</button></div>`}
            </div>
          </div>
        ` : html`
          <div class="poker-action-area">
            <div class="poker-turn-status">Mano terminada · ${game.lastHand?.handName || ''}</div>
            ${game.lastHand?.winners?.length ? html`<div class="poker-waiting">Ganador${game.lastHand.winners.length > 1 ? 'es' : ''}: ${game.lastHand.winners.map((winner) => winner.name).join(' · ')}.</div>` : null}
            ${canStart && html`<button type="button" class="poker-primary" onClick=${startHand}>REPARTIR · NUEVA MANO</button>`}
          </div>
        `}
      </div>
    `}
    ${globalLeaderboardOpen && !solo && html`
      <div class="global-score-backdrop" role="presentation" onClick=${() => setGlobalLeaderboardOpen(false)}>
        <section class="global-score-dialog poker-global-dialog" id="poker-global-leaderboard" role="dialog" aria-modal="true" aria-labelledby="poker-global-title" onClick=${(event) => event.stopPropagation()}>
          <button type="button" class="global-score-close" aria-label="Cerrar clasificación" onClick=${() => setGlobalLeaderboardOpen(false)}>×</button>
          <span class="global-score-kicker">PÓKER · CINCO SALAS</span>
          <h2 class="global-score-title" id="poker-global-title">TOP 10 · PUNTOS ACUMULADOS</h2>
          <div class="score-list">
            ${globalLeaders.length ? globalLeaders.slice(0, 10).map((entry, index) => html`
              <div class=${`score-row ${entry.addr === me ? 'is-self' : ''}`} key=${entry.addr}>
                <span class="rank-number">${index + 1}</span>
                <button type="button" class="score-name profile-link" style=${nameStyleFor(entry.addr)} title=${`Ver perfil de ${entry.name || 'Jugador'}`} onClick=${() => onOpenProfile(entry.addr, entry.name || 'Jugador')}>${entry.name || 'Jugador'}${entry.addr === me ? ' · tú' : ''}</button>
                <strong class="score-points">${Number(entry.points) || 0}<small> pts</small></strong>
              </div>
            `) : html`<div class="empty-score">Todavía no hay puntos acumulados en Póker.</div>`}
          </div>
          <span class="global-score-note">Puntos acumulados sumando las cinco salas multijugador de Póker.</span>
        </section>
      </div>
    `}
    ${betNotice && html`<aside class="poker-bet-notice" role="status" aria-live="polite">
      <span class="poker-bet-notice-copy"><strong style=${winnerNameStyle(betNotice.addr)}>${betNotice.name || 'Jugador'}</strong>${` ${betNoticeSummary}`}</span>
    </aside>`}
    ${sideAwardNotice && sideAwardNotice.handId !== game.lastHand?.handId && html`<aside class="poker-side-award-toast" role="status" aria-live="assertive">
      <strong>APUESTA EXTRA GANADA</strong>
      ${sideAwardNotice.awards.map((award, index) => html`<span key=${`${award.addr}-${award.handName}-${index}`}>
        <b class="poker-winner-name" style=${winnerNameStyle(award.addr)}>${award.name || 'Jugador'}</b> ganó <b>${award.handName}</b> · <strong>+${Number(award.prize) || 0} puntos</strong>
        ${Array.isArray(award.cards) && award.cards.length > 0 && html`<span class="poker-side-award-cards" aria-label=${`Cartas ganadoras de ${award.handName}`}>
          <small>${award.handName === 'Par negro' ? 'PAR NEGRO · MISMO VALOR, PALO NEGRO' : 'TRIPLETA · TRES VALORES CONSECUTIVOS, MISMO PALO'}</small>
          ${award.cards.map((card, cardIndex) => html`<${PlayingCard} card=${card} small=${true} key=${`${award.addr}-${award.handName}-${cardIndex}`} />`)}
        </span>`}
      </span>`)}
    </aside>`}
    ${activeNotice && html`
      <div class="poker-result-backdrop">
        <section class="poker-result-dialog" role="status" aria-live="assertive" aria-atomic="true">
          <button type="button" class="result-window-close" aria-label="Cerrar resultado" title="Cerrar resultado" onClick=${() => setResultNotice(null)}>×</button>
          <span class="poker-result-emoji" aria-hidden="true">${activeNotice.awards.some((award) => award.type === 'side') ? '💰' : '🏆'}</span>
          <span class="poker-result-kicker">${sideAwardNotices.length ? 'RESULTADO DE LA MANO · PREMIOS EXTRA' : 'RESULTADO DE LA MANO'}</span>
          <span class="poker-result-time">Resultado · ${new Date(Number(activeNotice.completedAt) || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
          ${sideAwardNotices.length > 0 && html`<section class="poker-side-award-highlight" aria-label="Ganadores de las apuestas extra">
            <strong>¡APUESTA EXTRA GANADA!</strong>
            ${sideAwardNotices.map((award, index) => html`<div class="poker-side-award-line" key=${`${award.addr || award.name}-${award.handName}-${index}`}>
              <span><button type="button" class="profile-link poker-winner-name" style=${winnerNameStyle(award.addr)} onClick=${() => onOpenProfile(award.addr, award.name || 'Jugador')}>${award.name || 'Jugador'}</button> ganó <b>${award.handName}</b></span>
              <strong>+${Number(award.prize) || 0} puntos</strong>
              ${Array.isArray(award.cards) && award.cards.length > 0 && html`<span class="poker-side-award-cards" aria-label=${`Cartas ganadoras de ${award.handName}`}>
                <small>${award.handName === 'Par negro' ? 'PAR NEGRO · MISMO VALOR, PALO NEGRO' : 'TRIPLETA · TRES VALORES CONSECUTIVOS, MISMO PALO'}</small>
                ${award.cards.map((card, cardIndex) => html`<${PlayingCard} card=${card} small=${true} key=${`${award.addr}-${award.handName}-${cardIndex}`} />`)}
              </span>`}
            </div>`)}
          </section>`}
          <h2>${handAwardNotices.length > 1 ? 'Ganadores de la mano' : handAwardNotices[0]?.addr
            ? html`<button type="button" class="profile-link poker-winner-name" style=${winnerNameStyle(handAwardNotices[0].addr)} title=${`Ver perfil de ${handAwardNotices[0].name || 'Jugador'}`} onClick=${() => onOpenProfile(handAwardNotices[0].addr, handAwardNotices[0].name || 'Jugador')}>${handAwardNotices[0].name || 'Jugador'}</button>`
            : handAwardNotices[0]?.name || 'Resultado de la mano'}</h2>
          <div class="poker-result-awards">
            ${handAwardNotices.map((award, index) => {
              const winningCards = (activeNotice.cardsByPlayer || []).find((entry) => entry.addr === award.addr);
              const bestCards = Array.isArray(award.cards) && award.cards.length
                ? award.cards
                : [...(winningCards?.cards || []), ...(activeNotice.communityCard ? [activeNotice.communityCard] : [])];
              return html`<div class="poker-result-award" key=${`${award.addr || award.name}-${index}`}>
                ${award.addr ? html`<button type="button" class="profile-link poker-winner-name" style=${winnerNameStyle(award.addr)} onClick=${() => onOpenProfile(award.addr, award.name || 'Jugador')}>${award.name || 'Jugador'}</button>` : html`<strong>${award.name || 'Jugador'}</strong>`}
                <span class="poker-result-hand-name">${award.type === 'side' ? `Apuesta extra · ${award.handName}` : award.handName || activeNotice.handName}</span>
                <b>${Number(award.prize) > 0 ? `+${Number(award.prize)} puntos` : `Bote: ${activeNotice.pot} puntos`}</b>
                ${bestCards.length > 0 && html`<div class="poker-result-award-cards" aria-label=${`Cartas exactas que formaron ${award.handName || activeNotice.handName || 'la mano ganadora'} de ${award.name || 'la persona ganadora'}`}>
                  <span>CARTAS QUE FORMARON LA MANO GANADORA</span>
                  <div class="poker-result-card-row">
                    ${bestCards.map((card, cardIndex) => {
                      const isCommunity = activeNotice.communityCard
                        && card.rank === activeNotice.communityCard.rank
                        && card.suit === activeNotice.communityCard.suit;
                      return isCommunity
                        ? html`<span class="poker-result-community-card" key=${`${award.addr}-community-${cardIndex}`}><small>COMÚN</small><${PlayingCard} card=${card} small=${true} /></span>`
                        : html`<${PlayingCard} card=${card} small=${true} key=${`${award.addr}-${cardIndex}-${card.rank}-${card.suit}`} />`;
                    })}
                  </div>
                </div>`}
              </div>`;
            })}
          </div>
        </section>
      </div>
    `}
  </section>`;
}
