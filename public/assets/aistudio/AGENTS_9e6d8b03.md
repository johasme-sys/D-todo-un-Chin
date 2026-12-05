# Agent guide — Watch2Gether / WebXDC app

This is a **WebXDC app** for the Watch2Gether platform. WebXDC apps are sandboxed, single-HTML-page web apps that run inside a chat client and share state across participants via a built-in update channel.

If you are an AI coding agent (Claude Code, Cursor, Codex, the w2gbuilder in-IDE agent, etc.) editing this folder, read this file before writing code. The constraints below are non-obvious and silently break things if violated.

## Hard platform constraints

1. **The apps are executed in sandboxed iframes without `allow-modals`.** `window.alert` silently returns `undefined`, `window.confirm` returns `false`, and `window.prompt` returns `null` — as if a dialog appeared and was instantly dismissed. **All confirmation / input UI must be in-app** (custom modal, inline confirm, etc.).
2. **No external network.** `fetch`, `XMLHttpRequest`, WebSockets, service workers — all blocked or pointless. All assets are local. Cross-user communication goes through the WebXDC update channel only.
3. **Updates replay on every load.** When the app starts, the update listener receives the entire history before any live updates. **Listeners must be idempotent and rebuild state from scratch** — never append to existing state on each event.
4. **Updates accumulate forever.** Every `session.send` persists for the lifetime of the chat room — there is no compaction. For long-running rooms this means longer load times and growing storage. Use the realtime channel (below) for ephemeral high-frequency data; only persist what truly needs to outlive a session.
5. **No synchronous user list.** WebXDC does not expose other participants. You only learn a user exists when they send an update. Player rosters / capacity / seat assignment are distributed-consensus problems — use `session.js` rather than rolling your own.
6. **Throttling.** The host throttles `session.send` to one call per `window.webxdc.sendUpdateInterval` ms (default 1000 ms) and caps payloads at `window.webxdc.sendUpdateMaxSize` bytes (default 128 KB). **Debounce or coalesce high-frequency events** (typing, cursor movement, drag) into one send per interval — never fire on every mousemove or keystroke.
7. **There is no host.** All clients are peers running identical code over the same update log. Don't designate a "leader" client for timer-driven events; use the broadcast-with-idempotency pattern (below).
8. **No build step.** The project ships as raw files — no bundler, transpiler, `package.json`, or `npm install`, whether you're editing through the IDE or an external editor with real shell access. Write plain browser-native JS/CSS/HTML directly; don't add build tooling or syntax that needs transpiling.

## Pre-installed libraries

These ship with every project and provide a foundation for the app to be developed.

- **`preact.js`** — Preact + hooks. Exports `h`, `render`, `useState`, `useEffect`, `useMemo`, `useRef`, `useReducer`, etc.
- **`htm.js`** — Tagged-template-literal HTML for Preact. Default export.
- **`session.js`** — Multi-user session library. Wraps WebXDC's update channel. **Use it instead of calling `window.webxdc.sendUpdate` / `setUpdateListener` / `joinRealtimeChannel` directly** — calling those bypasses roster logic, replay watermarks, and identity stamping. This isn't just a missed nicety: `setUpdateListener` only ever has **one** active callback — registering it again doesn't add a second subscriber, it silently *replaces* session.js's own listener, and from that point on the roster, `session.subscribe`, and resets stop receiving events for the rest of the app's life. If your app needs another stream of updates alongside session.js's multiplayer sync (e.g. syncing a save profile, a settings blob, anything else that should ride the same update log), send and receive it through `session.send` / `session.subscribe` with your own payload shape — never register a second raw listener.
- **`tokens.css`** — design tokens as CSS variables. Extensible.
- **`webxdc.js`** — provided by the host. Available as `window.webxdc`. The IDE provides a stub for local preview. Don't bundle a copy.

## Building a multi-user app with session.js

Think in **two layers** — most confusion comes from conflating them:

1. **The shared log + deterministic reducer — *every* app.** Shared state is rebuilt by replaying an ordered log of updates: you broadcast actions with `session.send`, and a pure reducer rebuilds state from `session.subscribe`. A chess game and a collaborative text editor are *both* "a reducer over a replayed action log." The determinism rules below apply to all of them.
2. **Coordination: claim / slots / capacity / authority — *only some* apps.** Turn-based or capped-roster apps add a roster on top of layer 1. **Collaborative, join-anytime apps skip this layer entirely** — no claim, no slots, no authority. Don't bolt a lobby onto a whiteboard.

Pick the shape that matches your app:

| Shape | Use for | Roster |
|---|---|---|
| **Open / collaborative** | text editor, todo list, whiteboard, chat, poll — anything everyone edits freely | none; `joinMode:'auto'`, everyone's a peer |
| **Fixed / bounded** | chess, tic-tac-toe, an N-seat game where the rest spectate | locked at game start; latecomers spectate |
| **Drop-in** | party / co-op games where players join between rounds | dynamic; admitted at defined points |

### Shape 1 — Open / collaborative (no roster, join anytime)

The common case. Everyone is a peer; there's no lobby, no `canStart` gate, no authority. `_from` is used only for *attribution* (who wrote this, whose cursor) — never to gate edits.

```js
import { createSession, useSession } from './session.js';
import { h, render } from './preact.js';
import htm from './htm.js';

const html = htm.bind(h);
// min:1 + auto → canStart is true immediately; render the app, no lobby.
const session = createSession({ capacity: { min: 1, max: Infinity }, joinMode: 'auto' });
```

**The hard part here is concurrent edits, not joining.** Two people edit at once; the log replays in order on every client. Pick a merge model:

- **Prefer a keyed collection with last-write-wins per item.** Model shared state as independent items (todos by id, cells, fields) so concurrent edits to *different* items never collide, and resolve same-item races with `_ts`. This sidesteps text-merge and covers most collaborative apps:

```js
function reducer(state, p) {
  switch (p.type) {
    case 'upsert': {  // payload: { id, text } + stamped _from/_ts
      const cur = state.items[p.id];
      if (cur && cur._ts > p._ts) return state;   // ignore an older edit that arrives late
      return { ...state, items: { ...state.items, [p.id]: { text: p.text, by: p._from, _ts: p._ts } } };
    }
    case 'remove': {
      const { [p.id]: _drop, ...rest } = state.items;
      return { ...state, items: rest };
    }
    default: return state;
  }
}
// add: session.send({ type: 'upsert', id: crypto.randomUUID(), text })
// The id is generated by the SENDER and carried in the payload — never generate ids
// (or read Date.now/Math.random) inside the reducer; that breaks replay determinism.
```

- **Operation-based free text** (`{type:'insert', pos, text}` / `{type:'delete', pos, len}`) only when you genuinely need a shared document. Absolute-position ops aren't commutative: concurrent inserts still **converge identically on every client** (determinism holds), but the merged result may not match what a human intended. True intent-preserving text merge needs OT/CRDT — usually more than worth hand-rolling, so prefer per-line or per-block items instead.

Avoid the naive `session.send({ type:'setDoc', text })` on every keystroke — it clobbers concurrent edits, bloats the forever-growing log, and hits the ~1/sec throttle. Send small, debounced operations.

### Shape 2 — Fixed / bounded roster (claim lobby, authority)

Only N players; the rest spectate. `joinMode:'claim'`, and a **claim lobby is not optional** — without it nobody can become a player.

```js
const session = createSession({ capacity: { min: 2, max: 2 }, joinMode: 'claim' });

function App() {
  const s = useSession(session);
  if (!s.canStart) return html`<${Lobby} s=${s} />`;
  return html`<${Game} s=${s} />`;
}

function Lobby({ s }) {
  return html`
    <main>
      <h1>Waiting for players…</h1>
      ${s.players.length > 0 && html`<${PlayerList} players=${s.players} />`}
      ${s.role === 'pending'   && html`<button onClick=${() => session.claim()}>Join as player</button>`}
      ${s.role === 'player'    && html`<p>Waiting for ${s.waitingFor} more…</p>`}
      ${s.role === 'spectator' && html`<p>Game is full — you'll be watching.</p>`}
    </main>
  `;
}
```

Show a spectator indicator inside the running app too (when `s.role === 'spectator'`) — once `canStart` is true, latecomers land straight on the game view and need to know they're only watching.

**Authority needs the roster *inside* the reducer — and the reducer must not read `session.state.players`** (that's a mutable external value; reading it breaks replay determinism). Snapshot the roster into the log at game start, so it becomes part of reducer state:

```js
// when the game starts, bake the players into a replayable action:
session.send({ type: 'startGame', players: session.state.players });

function reducer(g, p) {
  switch (p.type) {
    case 'startGame': return { ...INITIAL, players: p.players };
    case 'move': {
      const mover = g.players[g.turn === 'w' ? 0 : 1];
      if (p._from !== mover.addr) return g;   // reject a move from the wrong player
      // …validate the move is legal, then apply…
    }
    default: return g;
  }
}
```

Because `startGame` is an ordinary update, every client — live or replaying — reconstructs the identical roster, so `_from` authority is consistent. A latecomer who opens the app mid-game replays the log, sees the current board, and is correctly a **spectator** (not in the snapshot — their moves are rejected); they get a seat in the *next* game.

### Shape 3 — Drop-in roster (players join between rounds)

The middle ground: bounded, but new players are admitted at defined points (e.g. between rounds). Use `joinMode:'claim'` with capacity to spare (`max` above the current player count). The joiner `session.claim()`s a free slot; **re-snapshot the roster at each round boundary** so they enter at a deterministic point:

```js
case 'newRound': return { ...g, round: g.round + 1, players: p.players, /* …reset round state… */ };
// broadcast with the current roster when a round starts:
session.send({ type: 'newRound', players: session.state.players });
```

Between snapshots the roster is fixed (mid-round authority stays stable); at each boundary it refreshes to include whoever joined. As in Shape 2, never gate on the live `session.state.players` inside the reducer — always go through a snapshotting action.

### Session state fields (`useSession(session)` returns)

- `s.role` — `'pending' | 'player' | 'spectator'`
- `s.slot` — `number | null` (your seat index if player)
- `s.players` — `[{ addr, name, slot }]`
- `s.canStart` — `boolean` (min players reached)
- `s.waitingFor` — `number` (players still needed)
- `s.resetTs` — `number` (reset watermark)

### Shared state vs local state

State all players must agree on (board, whose turn, score, game-over) goes through `session.send`. State that's per-player (currently-selected square, hover, modal open/closed) stays in `useState`.

**Before writing any code, enumerate every action that mutates shared state** (moves, votes, resets, score changes, game-over, settings toggles, chat messages, etc.) and route each one through `session.send`. Missing a single one creates a silent desync.

**The pattern:** initialize local state, subscribe once in a `useEffect`, broadcast actions with `session.send`, let the subscribe handler apply them.

```js
function Game({ s }) {
  const [board, setBoard] = useState(initialBoard);
  const [turn, setTurn] = useState('white');
  const [selected, setSelected] = useState(null); // local UI only

  useEffect(() => session.subscribe((u) => {
    const p = u.payload;
    if (p.type === 'move') {
      setBoard(b => applyMove(b, p.src, p.dst));
      setTurn(t => t === 'white' ? 'black' : 'white');
    }
  }), []);

  const myColor = s.slot === 0 ? 'white' : 'black';
  const myTurn = turn === myColor && s.role === 'player';

  function onSquareClick(row, col) {
    if (!myTurn) return;
    if (selected) {
      session.send({ type: 'move', src: selected, dst: [row, col] });
      setSelected(null);
      // Do NOT setBoard/setTurn here — the subscribe handler fires when the
      // broadcast lands (your own sends echo back). One code path applies moves.
    } else {
      setSelected([row, col]);
    }
  }
}
```

Rules:
- **Don't mirror shared state into `useState` and mutate it locally on user actions.** If both sides set state independently, they desync. Send the action, let subscribe apply it.
- **Your own `send` echoes back through `subscribe`** — sender and receivers run identical code. (This is true only of `session.send`; the realtime channel does **not** echo to the sender — see the realtime section.)
- **`subscribe` replays the full update history** on first call, so late joiners and page reloads rebuild current state. The handler must be deterministic from the update log alone — don't read mutable external values inside it (no `Date.now()`, no `Math.random()`, no reads of mutable refs).
- **Determinism is transitive — it covers every function the reducer *calls*, not just the reducer body.** A helper that *looks* pure but reaches for `Math.random()` / `Date.now()` / a mutable ref is just as poisonous as doing it inline; replaying peers compute different state and silently desync. If the reducer calls it, it must be pure too.
- **Need randomness or a timestamp in shared state?** Generate it **in the sender** and put the concrete value in the payload (`session.send({ type:'spawn', seed })`), **or** derive it deterministically from `_ts` / `_from` inside the reducer (e.g. `const gap = update._ts % cols`). Never call `Math.random()` / `Date.now()` while building shared state — that's the single most common desync bug.
- **Smoke-test by reloading the page mid-session.** A fresh load should converge to the same state every other client sees. If it doesn't, the reducer is reading something it shouldn't, or an action is missing a `session.send`. This catches the most common form of determinism bug before it surfaces in real chats.
- **Sender & timestamp live under `_from` and `_ts`.** `session.send` stamps every update with `_from` (the *sender's* address — use it for authority checks) and `_ts` (the sender's `Date.now()`). Read those in your reducer; never set them yourself. **All `_`-prefixed field names are reserved by session.js** (it also uses `_channel`/`_type`), and sending a payload that contains one throws with a clear message. Your own field names — including `from`/`to`/`type` — are never touched, so use whatever reads naturally. Note `_ts` reflects the sender's clock, so cross-device timing math can drift by seconds; clamp deadline calculations with `Math.max(0, …)`.
- **Replay delivers old facts, not new events.** Anything that should only happen for genuinely new live updates (animations, sounds, notifications) must be skipped during replay.

### Prefer a single reducer for nontrivial state

The example above uses individual `setState` calls in subscribe. That's fine for 2–3 action types. Once you have more, collapse the shared state into one shape and one pure reducer:

```js
function reducer(state, p) {
  switch (p.type) {
    case 'move':   return { ...state, board: applyMove(state.board, p.src, p.dst), turn: flip(state.turn) };
    case 'resign': return { ...state, winner: p._from === state.players[0].addr ? 'black' : 'white' };
    default:       return state;
  }
}

const [g, dispatch] = useReducer(reducer, INITIAL);
useEffect(() => session.subscribe((u) => dispatch(u.payload)), []);
```

This naturally enforces the determinism rule (the reducer signature `(state, payload) → state` can't sneak in `Date.now()` or external reads), and it scales cleanly past half a dozen action types. Authority checks (`p._from === currentDrawer.addr`, etc.) belong inside the reducer too, so they apply on replay as well as live.

### Realtime channel — ephemeral, fast, no authority enforced

`session.realtime.send(msg)` / `session.realtime.onMessage(cb)` is a separate channel with very different properties from `session.send`:

- **Not persisted.** Messages are lost if not received live; they don't replay to late joiners or reloaded tabs.
- **Not throttled.** You can send hundreds per second.
- **No sender authority enforced.** Anyone in the room can send. If sender-gating matters (only the drawer should send strokes), check it in your handler.
- **No local echo.** The opposite of `session.send`: your own realtime messages are **never** delivered to your own `onMessage` — only other peers receive them. Drive your own live feedback (your in-progress stroke, your own cursor) directly from local state and render it alongside the shared state; realtime exists only so *others* can see it. The symptom of getting this wrong: everyone else sees your live input, but your own screen shows nothing until the persisted `session.send` lands.

Use it for high-frequency ephemeral data: cursor positions, drawing strokes, presence pings, typing indicators. **Never persist per-tick events one at a time** — payload bloat and throttle collisions. Either coalesce into a batch via `session.send` every ~1 s, or accept the data lives only on realtime.

The common idiom is **triple-source rendering** in a dual-channel app: your own in-progress input from local state (zero latency), other peers' live input from realtime, and the durable result from batched `session.send`. On commit, clear the local in-progress entry before (or when) sending, and have the reducer drop realtime preview entries by id once their persisted echo arrives — otherwise strokes double-draw.

### Broadcast-with-idempotency pattern (no-host coordination)

When you'd reach for a "host" client — turn clocks, vote-close timeouts, round transitions — use this instead. Every client fires the event from its own `useEffect`. The reducer accepts the first one to land and ignores the rest. The deduplication key is a stable id (round number, sequence counter, etc.).

```js
// Every client runs this. Whichever broadcast lands first wins.
useEffect(() => {
  if (g.phase !== 'voting' || !g.deadline) return;
  const t = setTimeout(() => {
    session.send({ type: 'closeVote', voteId: g.voteId });
  }, Math.max(0, g.deadline - Date.now()));
  return () => clearTimeout(t);
}, [g.phase, g.voteId, g.deadline]);

// Reducer dedupes:
case 'closeVote':
  if (state.phase !== 'voting' || p.voteId !== state.voteId) return state;
  return { ...state, phase: 'tallied' };
```

This is the WebXDC analogue of leader election — there is no leader, so everyone tries and the first one through wins. Cost: a handful of redundant updates per transition. Cheap and robust.

### Reset & rematch

`session.reset()` is a **full reset**: it broadcasts a watermark that makes session.js drop *all* earlier updates from your subscribers — **including the claims, so the roster is cleared too**. In `joinMode:'auto'` clients silently re-claim (seamless). In `joinMode:'claim'` players are *not* auto-re-claimed, so a full reset sends everyone **back to the lobby** to re-`claim()`. Pick the mode deliberately:

- **Fresh board, same players (the usual "rematch").** Do *not* call `session.reset()` — it would bounce a claim-mode game back to the lobby. Broadcast your own action and reset state in the reducer, keeping the roster:
  ```js
  case 'newGame': return { ...INITIAL, players: g.players };   // keep the seats
  // button: session.send({ type: 'newGame', players: session.state.players })
  ```
- **Clear the seats / fully start over.** Use `session.reset()`, and re-initialize local state in an `onReset` handler:
  ```js
  useEffect(() => session.onReset(() => dispatch({ type: '__reset__' })), []);
  // reducer: case '__reset__': return INITIAL;
  ```

Always offer a reset / new-game control somewhere for stuck or finished sessions.

**WebXDC can't tell you when a user *leaves*.** There's no presence or disconnect signal — you only ever learn a user *exists* (when they send), never that they're gone. So a player who closes the app mid-game leaves their seat "filled" and the game stalls on their turn. Don't design around detecting departures; give players an escape hatch instead — a resign button, or an idempotent timeout any client can fire (see the broadcast-with-idempotency pattern) — so a game can always reach an end.

## Debugging interactive UI

When a user reports that an interaction does nothing:

1. Reproduce the complete user flow before editing.
2. Trace the event from the rendered element through every early-return guard.
3. Verify that the element's visual meaning matches its underlying data. For
   transformed, sorted, filtered, or flipped views, check the first and last
   rendered items explicitly.
4. Distinguish "the event did not fire" from "the event fired but validation
   rejected it." Add temporary logging or visible feedback when necessary.
5. Treat possible causes as hypotheses. Do not state a root cause without
   evidence from the code, console output, or a successful reproduction, and do
   not present discarded hypotheses as fixes.
6. Make the smallest targeted change, then repeat the original user flow.
   Successful file-tool calls only prove that files changed; they do not prove
   that the reported bug is fixed.

For silent guards such as `if (!myTurn) return`, make the rejected state clear
in the UI whenever practical. A disabled control, cursor change, status label,
or short inline explanation is better than an interaction that appears broken.

## For grids, boards, tile maps, diagrams, canvases, and other spatial interfaces

Array order is render order: unless CSS explicitly changes placement, the first
grid item appears at the top-left. When orienting a board, grid, map, timeline,
or other transformed spatial view, verify both the visual layout and its mapping
back to the underlying data.

For a player-oriented board, test both perspectives and confirm that:

- the player's own pieces appear at the bottom and the opponent's at the top;
- rows, columns, files, ranks, and labels match the displayed orientation;
- clicking a visually owned piece maps to the expected underlying owner;
- the first and last rendered rows contain the expected data; and
- move/authority validation agrees with what the UI tells the user they own.
- Preserve the intended geometry of the interactive surface. If cells are meant to be square, use an explicit square aspect ratio and equal grid tracks.
- **A percentage height or `minmax(0, 1fr)` row doesn't error when an ancestor's height is indefinite — it silently resolves to zero.** `tokens.css` gives `html`, `body`, and `#app` a real `height: 100%`, so the chain starts correctly — but that only covers `#app` itself. Every element you add *between* `#app` and the surface needs its own explicit `height` (not just `min-height: 0`, which constrains shrinking but establishes nothing) to carry that height further down, and a grid row only has a real height to give its children if the grid *container* has one. Missing a single link anywhere in that chain is the single most common cause of "the board/game area collapsed to nothing," and it reproduces even when every other rule correctly follows the patterns in this section. **Re-verify the whole chain after every layout-changing media query**, not just at the default breakpoint — a portrait/landscape override that redefines `grid-template-rows`/`grid-template-columns` without repeating `height: 100%` on that same rule silently breaks the chain for that orientation only, which a test in just one orientation won't catch.
- Prevent responsive parents from collapsing the surface unexpectedly. Establish a real width or height at each breakpoint, account for flex/grid shrink behavior, and avoid relying on indefinite percentage dimensions.
- **Ensure cells do not change size because of their contents — constrain every axis, not just columns, and apply `box-sizing: border-box` throughout so borders/padding don't inflate the constrained size.** `grid-template-columns: repeat(8, minmax(0, 1fr))` alone still lets rows size to whichever row's content is currently tallest (a rank full of chess pieces vs. an empty rank is the classic case). Set matching tracks on both axes:

```css
.board {
  display: grid;
  grid-template-columns: repeat(8, minmax(0, 1fr));
  grid-template-rows: repeat(8, minmax(0, 1fr));
  aspect-ratio: 1;
}
```
- **When the surface shares its parent with status text or controls below it, don't size the surface from the viewport — give it its own area.** Split the shared parent into a shrinking surface row and a fixed status row, then size the surface from its own row instead of guessing how much space the rest of the layout needs:

```css
.content {
  height: 100%; /* #app already has a real height (tokens.css) — carry it forward explicitly here */
  display: grid;
  grid-template-rows: minmax(0, 1fr) auto; /* surface row, then status row */
  min-height: 0;
}
.surface-area {
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  display: grid;
  place-items: center;
  container-type: size;
}
.board {
  width: min(100%, 100cqh, 23rem);
  height: min(100%, 100cqw, 23rem);
  max-width: 100%;
  max-height: 100%;
  aspect-ratio: 1;
}
```
- Content inside a cell must scale to the cell, not to the viewport. Constrain visual content with both `max-width: 100%` and `max-height: 100%`; use `object-fit: contain` or equivalent sizing where appropriate. Size cell content from its cell rather than the viewport.
- Account for content whose visual bounds exceed its CSS box, including fonts, icons, images, and SVGs. Set suitable line heights and clip or contain overflow so content cannot alter neighboring cells or escape its field.
- Test the smallest supported embed sizes, specifically 300×300 pixels. Verify that:
  - the interactive surface does not collapse;
  - all cells retain equal dimensions;
  - the first, last, smallest, and largest cells render correctly;
  - the largest content remains fully contained; and
  - the layout reflows rather than becoming unusably cramped.

## UI: Preact + htm

```js
import { h, render, useState } from './preact.js';
import htm from './htm.js';
const html = htm.bind(h);

function App() {
  const [count, set] = useState(0);
  return html`<button onClick=${() => set(count + 1)}>${count}</button>`;
}
render(html`<${App} />`, document.getElementById('app'));
```

## Project layout

```
index.html          entry point — loads webxdc.js, app.js, tokens.css, app.css
app.js              your app code (Preact + htm)
app.css             your app styles (use tokens from tokens.css)
preact.js htm.js session.js tokens.css   — vendored, do not edit (tokens.css is extensible)
```

Keep `index.html` tiny: load `tokens.css` then `app.css`, then `<script src="webxdc.js"></script>`, then `<script type="module" src="app.js"></script>`. Subfolders are fine (`img/`, `lib/`, etc.); the entry remains `index.html` at the root.

## Style

- **Use existing tokens first.** Read `tokens.css` to see what's defined (colors, spacing, type scale, radius, etc.) and prefer those variables in `app.css` over raw values.
- **Extend semantically when you need to.** If the app introduces a new visual concept (e.g. a chess board needs `--color-board-light` / `--color-board-dark`), add new tokens at the bottom of `tokens.css`'s `:root` block. Name them by *meaning*, not appearance (`--color-board-light`, not `--color-beige`).
- **Never overwrite or rename existing tokens** — other apps depend on them.
- **Put app-specific style rules in `app.css`.** Use tokens. Inline a raw value only for genuinely one-off cases.
- UI should be attractive and responsive. Always handle the empty/initial state explicitly.
- **Layouts must work in both portrait and landscape, down to the smallest real embed sizes.** The host iframe's aspect ratio varies — mobile chat clients give tall, narrow windows; desktop ones give wide, short ones. Design and test against the minimum sizes apps actually run at: **300x300 pixels**. Design reflows (flex/grid wrap, stacked → side-by-side via media queries) rather than assumptions like "sidebar on the right" or fixed pixel widths, and let the layout scale up cleanly on larger screens from there — not just fit at the minimum, but use the extra space well.
- **Build only what the functionality needs — no clutter.** Don't add a page header, app title, description text, or help/instructions UI unless the user explicitly asked for one — the user already knows what app they're using; restating it in-app is overhead, not information. A request like "build a memory matching game" is not a request for a title bar reading "Memory Game" above the board. Every extra element competes for space that's already tight at 300x300 pixels, and is frequently the actual reason an app ends up needing to scroll (see "Fit the viewport" below) — favor the app's actual interactive surface over decorative or explanatory chrome around it.
- **Fit the viewport — don't scroll it.** The app's interactive surface should fit entirely within the embed at every supported size; the page itself should never need a scrollbar. Build so elements scale and rearrange to fit the available space, not so content gets taller than the screen:
  - Prefer fluid sizing (`clamp()`, viewport units, flex/grid with `minmax(0, …)` tracks) over fixed pixel heights that don't shrink.
  - **Don't size an element by subtracting a guessed pixel amount from a viewport unit** (`calc(100vh - 224px)` to "leave room" for a header/footer/status line above or below it). That constant is a guess at the combined height of every sibling at every supported size and text length, and it's wrong the moment any of them changes — this is exactly how a board ends up overlapping its own status text, or clipped at the bottom, on the very first try. It still looks like fluid sizing (it has a `vh` in it), which is what makes it easy to reach for despite the rule above. Give the element its own dedicated row/area instead (e.g. `grid-template-rows: minmax(0, 1fr) auto` on the shared parent) so its size comes from actual leftover layout space, not arithmetic on the viewport — see the "grids, boards, tile maps" section above for the concrete pattern.
  - When space is tight, shrink or reflow elements (smaller type, tighter spacing, stacked → compact) rather than letting them overflow.
  - **Exception, not the default:** a genuinely unbounded list (a long chat log, a leaderboard, a big inventory) may need to scroll — but only that panel, in its own contained `overflow-y: auto` region. The app shell around it (controls, header if any, score) must stay fixed and visible; never let the whole page scroll to reach it.
  - Verify at the same minimum sizes already required above (300x300 pixels): no scrollbar should appear, and every control should still be reachable without scrolling.
- Ensure colors provide enough contrast to make text and icons clearly visible.

## What "running" looks like

There is no `npm run dev`. The Watch2Gether IDE provides a live preview iframe with two simulated users; external editors don't run the app — they just edit files. If you migrate this project back into the IDE, the preview reflects your changes via polling. For standalone use, you need a WebXDC-compatible host.

## Project-specific notes

<!-- Add notes about THIS app's conventions, gameplay rules, data shapes, etc. here. -->
