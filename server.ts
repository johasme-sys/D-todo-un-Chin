import express from 'express';
import http from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const app = express();
const server = http.createServer(app);

app.use(express.json());

// Persistent storage directory for Top 10 and room backup
const DATA_DIR = path.resolve(__dirname, 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
const TOP10_FILE = path.join(DATA_DIR, 'top10.json');

// Initial default Top 10 leaderboard
const DEFAULT_TOP10 = [
  { id: 't1', nombre: 'P@nd@S', puntos: 1250 },
  { id: 't2', nombre: 'Mente Rápida', puntos: 980 },
  { id: 't3', nombre: 'Super Oro', puntos: 870 },
  { id: 't4', nombre: 'TriviaMaster', puntos: 740 },
  { id: 't5', nombre: 'Cerebrito', puntos: 690 },
  { id: 't6', nombre: 'El Rayo', puntos: 580 },
  { id: 't7', nombre: 'Sabio', puntos: 510 },
  { id: 't8', nombre: 'Curioso', puntos: 430 },
  { id: 't9', nombre: 'Veloz', puntos: 380 },
  { id: 't10', nombre: 'Novato Pro', puntos: 310 },
];

function loadTop10(): any[] {
  try {
    if (fs.existsSync(TOP10_FILE)) {
      const data = fs.readFileSync(TOP10_FILE, 'utf-8');
      const parsed = JSON.parse(data);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch (err) {
    console.warn('Could not read top10 file, using defaults:', err);
  }
  return DEFAULT_TOP10;
}

let top10Leaderboard = loadTop10();

function saveTop10(entries: any[]) {
  try {
    top10Leaderboard = entries;
    fs.writeFileSync(TOP10_FILE, JSON.stringify(entries, null, 2), 'utf-8');
    // If Supabase environment is configured, sync in background
    syncSupabaseTop10(entries).catch(() => {});
  } catch (err) {
    console.error('Error saving top10 file:', err);
  }
}

// Optional Supabase cloud synchronization
async function syncSupabaseTop10(entries: any[]) {
  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !supabaseKey) return;

  try {
    await fetch(`${supabaseUrl}/rest/v1/top10_leaderboard`, {
      method: 'POST',
      headers: {
        'apikey': supabaseKey,
        'Authorization': `Bearer ${supabaseKey}`,
        'Content-Type': 'application/json',
        'Prefer': 'resolution=merge-duplicates',
      },
      body: JSON.stringify(entries.map((e, index) => ({
        id: e.id || `entry_${index}`,
        nombre: e.nombre || 'Jugador',
        puntos: Number(e.puntos) || 0,
        updated_at: new Date().toISOString(),
      }))),
    });
  } catch (e) {
    // Graceful offline fallback
  }
}

// REST endpoints
app.get('/api/top10', (_req, res) => {
  res.json({ success: true, top10: top10Leaderboard });
});

app.post('/api/top10', (req, res) => {
  const { id, nombre, puntos } = req.body;
  if (!nombre) {
    res.status(400).json({ error: 'Nombre es requerido' });
    return;
  }
  const cleanName = String(nombre).trim();
  const cleanPoints = Math.max(0, Number(puntos) || 0);

  const existingIndex = top10Leaderboard.findIndex(
    (e) => (id && e.id === id) || e.nombre.toLowerCase() === cleanName.toLowerCase()
  );

  let updated = [...top10Leaderboard];
  if (existingIndex >= 0) {
    updated[existingIndex] = {
      ...updated[existingIndex],
      puntos: Math.max(updated[existingIndex].puntos, cleanPoints),
    };
  } else {
    updated.push({
      id: id || `usr_${Date.now()}`,
      nombre: cleanName,
      puntos: cleanPoints,
    });
  }

  updated.sort((a, b) => b.puntos - a.puntos);
  updated = updated.slice(0, 10);
  saveTop10(updated);

  broadcast({ type: 'top10_sync', top10: updated });
  res.json({ success: true, top10: updated });
});

// Authoritative shared room state
interface ConnectedClient {
  ws: WebSocket;
  addr: string;
  name: string;
  joinedAt: number;
  lastSeen: number;
}

const activeClients = new Map<WebSocket, ConnectedClient>();

interface RoomState {
  triviaActiva: string;
  round: number;
  startedAt: number;
  deadline: number;
  history: any[];
}

const roomState: RoomState = {
  triviaActiva: '',
  round: 0,
  startedAt: 0,
  deadline: 0,
  history: [],
};

function getActivePlayers() {
  return Array.from(activeClients.values()).map((c, index) => ({
    addr: c.addr,
    name: c.name || 'Jugador',
    slot: index,
  }));
}

function broadcast(data: any, exceptWs?: WebSocket) {
  const json = JSON.stringify(data);
  for (const [ws] of activeClients) {
    if (exceptWs && ws === exceptWs) continue;
    if (ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(json);
      } catch (err) {
        console.warn('Failed to send to client:', err);
      }
    }
  }
}

// WebSocket server attached to the HTTP server
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws) => {
  const client: ConnectedClient = {
    ws,
    addr: `usr_${Math.random().toString(36).slice(2, 9)}`,
    name: 'Jugador',
    joinedAt: Date.now(),
    lastSeen: Date.now(),
  };
  activeClients.set(ws, client);

  ws.on('message', (messageRaw) => {
    try {
      const msg = JSON.parse(messageRaw.toString());
      client.lastSeen = Date.now();

      if (msg.type === 'init') {
        if (msg.addr) client.addr = msg.addr;
        if (msg.name) client.name = msg.name;

        // Broadcast presence immediately to everyone so EN SALA is accurate
        const players = getActivePlayers();
        broadcast({ type: 'presence', players });

        // Send initialization state to the newly connected client
        ws.send(JSON.stringify({
          type: 'init_ack',
          players,
          history: roomState.history,
          triviaActiva: roomState.triviaActiva,
          round: roomState.round,
          startedAt: roomState.startedAt,
          deadline: roomState.deadline,
          serverTime: Date.now(),
          top10: top10Leaderboard,
        }));
      } else if (msg.type === 'send') {
        const update = msg.update;
        if (!update || !update.payload) return;
        const payload = update.payload;

        // Authoritative trivia mode selection: when first player picks, mode becomes active for everyone
        if (payload.type === 'triviaActiva') {
          roomState.triviaActiva = payload.mode || '';
        } else if (
          payload.type === 'startRound' ||
          payload.type === 'writtenStartRound' ||
          payload.type === 'wordStartRound' ||
          payload.type === 'orderStartRound'
        ) {
          if (!roomState.triviaActiva) {
            roomState.triviaActiva = payload.type === 'writtenStartRound' ? 'written'
              : payload.type === 'wordStartRound' ? 'word'
              : payload.type === 'orderStartRound' ? 'order' : 'choice';
          }
          roomState.round = payload.round || (roomState.round + 1);
          roomState.startedAt = Date.now();
          // Server authoritative 60-second timer
          roomState.deadline = roomState.startedAt + 60_000;
          payload._ts = roomState.startedAt;
        } else if (payload.type === 'triviaForceReset' || payload.type === '__reset__') {
          roomState.triviaActiva = '';
          roomState.round = 0;
          roomState.startedAt = 0;
          roomState.deadline = 0;
        }

        // Keep replay history bounded to last 350 updates
        roomState.history.push(update);
        if (roomState.history.length > 350) {
          roomState.history.shift();
        }

        // Broadcast to ALL connected clients (including sender for echo)
        broadcast({ type: 'update', update });
      } else if (msg.type === 'realtime') {
        // High-frequency ephemeral data (guesses, chat, sound events)
        const obj = msg.obj;
        // For guessPreview, broadcast to all players so everybody sees answers instantly
        broadcast({ type: 'realtime', obj }, obj?.type === 'guessPreview' ? undefined : ws);
      } else if (msg.type === 'top10_save') {
        if (Array.isArray(msg.entries)) {
          saveTop10(msg.entries.slice(0, 10));
          broadcast({ type: 'top10_sync', top10: top10Leaderboard });
        }
      }
    } catch (e) {
      console.error('Error handling WS message:', e);
    }
  });

  ws.on('close', () => {
    activeClients.delete(ws);
    // Broadcast updated presence immediately
    broadcast({ type: 'presence', players: getActivePlayers() });
  });

  ws.on('error', () => {
    activeClients.delete(ws);
    broadcast({ type: 'presence', players: getActivePlayers() });
  });
});

// Periodic authoritative 60-second timer & presence heartbeat check
setInterval(() => {
  const now = Date.now();

  // If a round is actively running on the server
  if (roomState.startedAt > 0 && roomState.deadline > 0) {
    const remainingMs = Math.max(0, roomState.deadline - now);

    // Broadcast time sync tick every second
    broadcast({
      type: 'time_tick',
      serverTime: now,
      deadline: roomState.deadline,
      remainingMs,
    });

    // Authoritative 60-second timeout
    if (remainingMs <= 0) {
      const mode = roomState.triviaActiva;
      const round = roomState.round;
      roomState.deadline = 0; // stop ticking until next round

      const timeoutPayload = mode === 'written'
        ? { type: 'writtenTimeout', round, roomId: 'trivia-sala-global', _from: 'server', _ts: now }
        : mode === 'word'
          ? { type: 'wordTimeout', round, _from: 'server', _ts: now }
          : mode === 'order'
            ? { type: 'orderTimeout', round, _from: 'server', _ts: now }
            : { type: 'timeout', round, _from: 'server', _ts: now };

      const timeoutUpdate = { payload: timeoutPayload };
      roomState.history.push(timeoutUpdate);
      broadcast({ type: 'update', update: timeoutUpdate });
    }
  }

  // Ping inactive sockets
  for (const [ws, client] of activeClients) {
    if (ws.readyState === WebSocket.OPEN) {
      try {
        ws.ping();
      } catch {
        activeClients.delete(ws);
      }
    } else {
      activeClients.delete(ws);
    }
  }
}, 1000);

// Set up frontend serving
async function setupFrontend() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on port ${PORT}`);
  });
}

setupFrontend().catch((err) => {
  console.error('Failed to start server:', err);
});
