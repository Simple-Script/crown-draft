import { randomBytes, randomInt } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createServer, type Server as HttpServer } from 'node:http';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Express } from 'express';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import type { Ack, GameModeId, RoomPublic, Team } from '../shared/types';
import { DEFAULT_TIMINGS, GameRoom, type RoomTimings, type Seat } from './GameRoom';

export interface ServerOptions {
  timings?: Partial<RoomTimings>;
  /** Allowed browser origins. Defaults to CLIENT_ORIGIN env or any origin. */
  corsOrigin?: string | string[] | boolean;
  tickMs?: number;
  onRoomChanged?: (room: GameRoom) => void;
  onRoomClosed?: (code: string) => void;
}

export interface GameServer {
  app: Express;
  httpServer: HttpServer;
  io: SocketIOServer;
  rooms: Map<string, GameRoom>;
  close: () => Promise<void>;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function makeCode(): string {
  let out = '';
  for (let i = 0; i < 5; i++) out += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return out;
}

function makeId(): string {
  return `p_${randomBytes(6).toString('hex')}`;
}

function makeToken(): string {
  return randomBytes(24).toString('hex');
}

function normalizeCode(value: unknown): string {
  return String(value ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : 'Unexpected server error';
}

/**
 * Creates the HTTP + Socket.IO server. Exported separately from index.ts so
 * integration tests can start it on an ephemeral port.
 */
export function createGameServer(options: ServerOptions = {}): GameServer {
  const timings: RoomTimings = { ...DEFAULT_TIMINGS, ...options.timings };
  const tickMs = options.tickMs ?? 50;
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '32kb' }));

  const rooms = new Map<string, GameRoom>();
  const httpServer = createServer(app);

  const envOrigin = process.env.CLIENT_ORIGIN?.split(',').map((s) => s.trim()).filter(Boolean);
  const corsOrigin = options.corsOrigin ?? (envOrigin && envOrigin.length ? envOrigin : true);

  const io = new SocketIOServer(httpServer, {
    cors: { origin: corsOrigin, methods: ['GET', 'POST'] },
    pingInterval: 10_000,
    pingTimeout: 8_000,
    maxHttpBufferSize: 64 * 1024,
  });

  app.get('/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'crown-draft-multiplayer',
      rooms: rooms.size,
      connected: io.engine.clientsCount,
      uptime: Math.round(process.uptime()),
    });
  });

  // Single-service deployment: when a built frontend exists (dist/), serve it
  // from this same server so the game needs only one public URL. In split
  // deployments this is harmless: Firebase Hosting can still serve dist/ and
  // the browser can connect here via VITE_SERVER_URL.
  const moduleDir = dirname(fileURLToPath(import.meta.url));
  const webDist = resolve(process.env.WEB_DIST_DIR || join(moduleDir, '../dist'));
  const webIndex = join(webDist, 'index.html');
  const serveWeb = existsSync(webIndex);
  const sendIndex: express.RequestHandler = (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    // Pass a path relative to `root`: an absolute path can contain dot-folders
    // (for example a home folder like .config), which the send module rejects.
    res.sendFile('index.html', { root: webDist });
  };
  if (serveWeb) {
    app.use('/assets', express.static(join(webDist, 'assets'), { maxAge: '1y', immutable: true, index: false }));
    app.use(express.static(webDist, { index: false, maxAge: '1h' }));
    app.get('/', sendIndex);
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      if (req.path === '/health' || req.path === '/api' || req.path.startsWith('/api/') || req.path.startsWith('/socket.io')) return next();
      if (req.path.includes('.')) return next();
      sendIndex(req, res, next);
    });
  } else {
    app.get('/', (_req, res) => {
      res.json({ ok: true, service: 'crown-draft-multiplayer', health: '/health' });
    });
  }

  // Test-only helper for the automated browser end-to-end test. It is disabled
  // unless the server is started with E2E_TEST_HOOKS=true and must never be
  // enabled in a public production deployment.
  if (process.env.E2E_TEST_HOOKS === 'true') {
    app.post('/api/test/weaken-team', (req, res) => {
      const code = normalizeCode(req.body?.code);
      const team = Number(req.body?.team);
      const room = rooms.get(code);
      if (!room || !room.engine || room.phase !== 'battle') {
        res.status(404).json({ ok: false, error: 'No active battle for that room.' });
        return;
      }
      if (team !== 0 && team !== 1) {
        res.status(400).json({ ok: false, error: 'team must be 0 or 1.' });
        return;
      }
      const hp = Math.max(1, Math.min(500, Number(req.body?.hp) || 1));
      for (const tower of room.engine.towers) {
        if (tower.team !== team) continue;
        tower.hp = hp;
        tower.cooldown = 9999;
      }
      // The tick loop broadcasts the weakened tower state on the next frame.
      res.json({ ok: true, code, team, hp });
    });
  }

  function pushRoom(room: GameRoom): void {
    for (const team of [0, 1] as Team[]) {
      const seat = room.players[team];
      if (!seat?.connected || !seat.socketId) continue;
      const socket = io.sockets.sockets.get(seat.socketId);
      if (!socket) continue;
      socket.emit('room:state', room.publicView(team));
    }
    room.engine?.clearFx();
    options.onRoomChanged?.(room);
  }

  function closeRoom(room: GameRoom, message: string): void {
    for (const socket of io.sockets.sockets.values()) {
      if (socket.data?.roomCode === room.code) {
        socket.emit('room:closed', { code: room.code, message });
        socket.leave(room.code);
        delete socket.data.roomCode;
        delete socket.data.team;
      }
    }
    rooms.delete(room.code);
    options.onRoomClosed?.(room.code);
  }

  function bindSocket(socket: Socket, room: GameRoom, seat: Seat): void {
    socket.data.roomCode = room.code;
    socket.data.team = seat.team;
    seat.socketId = socket.id;
    seat.connected = true;
    seat.disconnectedAt = undefined;
    void socket.join(room.code);
  }

  function context(socket: Socket): { room: GameRoom; team: Team; seat: Seat } | null {
    const code = socket.data?.roomCode as string | undefined;
    const team = socket.data?.team as Team | undefined;
    if (!code || (team !== 0 && team !== 1)) return null;
    const room = rooms.get(code);
    if (!room) return null;
    const seat = room.players[team];
    if (!seat || seat.socketId !== socket.id) return null;
    return { room, team, seat };
  }

  function generateUniqueCode(): string {
    for (let i = 0; i < 50; i++) {
      const code = makeCode();
      if (!rooms.has(code)) return code;
    }
    throw new Error('Could not allocate a room code');
  }

  function makeRoom(now: number): GameRoom {
    return new GameRoom(generateUniqueCode(), timings, now, randomInt(0x7fffffff));
  }

  function reject(socket: Socket, ack: unknown, code: string, message: string): void {
    const fn = typeof ack === 'function' ? (ack as (a: Ack) => void) : null;
    fn?.({ ok: false, error: { code, message } });
  }

  function okAck<T>(ack: unknown, data?: T): void {
    const fn = typeof ack === 'function' ? (ack as (a: Ack<T>) => void) : null;
    fn?.({ ok: true, data });
  }

  io.on('connection', (socket) => {
    socket.on('room:create', (payload: { name?: string } | undefined, ack?: unknown) => {
      try {
        if (socket.data?.roomCode) return reject(socket, ack, 'ALREADY_IN_ROOM', 'Leave your current room first.');
        const now = Date.now();
        const room = makeRoom(now);
        const id = makeId();
        const token = makeToken();
        const joined = room.addPlayer(payload?.name, id, token, now);
        if (!joined.ok || !joined.data) {
          return reject(socket, ack, joined.error?.code ?? 'CREATE_FAILED', joined.error?.message ?? 'Could not create room.');
        }
        rooms.set(room.code, room);
        const seat = joined.data.seat;
        bindSocket(socket, room, seat);
        okAck(ack, { code: room.code, playerId: id, token, team: seat.team, state: room.publicView(seat.team) });
        pushRoom(room);
      } catch (e) {
        reject(socket, ack, 'SERVER_ERROR', errorMessage(e));
      }
    });

    socket.on('room:join', (payload: { name?: string; code?: string } | undefined, ack?: unknown) => {
      try {
        if (socket.data?.roomCode) return reject(socket, ack, 'ALREADY_IN_ROOM', 'Leave your current room first.');
        const code = normalizeCode(payload?.code);
        const room = rooms.get(code);
        const now = Date.now();
        if (!room || now >= room.expiresAt) {
          if (room) closeRoom(room, 'That room expired.');
          return reject(socket, ack, 'ROOM_NOT_FOUND', 'Room not found. Check the code and try again.');
        }
        const id = makeId();
        const token = makeToken();
        const joined = room.addPlayer(payload?.name, id, token, now);
        if (!joined.ok || !joined.data) {
          return reject(socket, ack, joined.error?.code ?? 'JOIN_FAILED', joined.error?.message ?? 'Could not join room.');
        }
        const seat = joined.data.seat;
        bindSocket(socket, room, seat);
        okAck(ack, { code: room.code, playerId: id, token, team: seat.team, state: room.publicView(seat.team) });
        pushRoom(room);
      } catch (e) {
        reject(socket, ack, 'SERVER_ERROR', errorMessage(e));
      }
    });

    socket.on('room:resume', (payload: { code?: string; playerId?: string; token?: string } | undefined, ack?: unknown) => {
      try {
        if (socket.data?.roomCode) return reject(socket, ack, 'ALREADY_IN_ROOM', 'This connection is already in a room.');
        const code = normalizeCode(payload?.code);
        const room = rooms.get(code);
        const now = Date.now();
        if (!room || now >= room.expiresAt) {
          if (room) closeRoom(room, 'That room expired.');
          return reject(socket, ack, 'ROOM_NOT_FOUND', 'That room is no longer available.');
        }
        const resumed = room.resume(String(payload?.playerId ?? ''), String(payload?.token ?? ''), socket.id, now);
        if (!resumed.ok || !resumed.data) {
          return reject(socket, ack, resumed.error?.code ?? 'RESUME_FAILED', resumed.error?.message ?? 'Could not resume.');
        }
        const seat = resumed.data.seat;
        const replacedSocketId = resumed.data.replacedSocketId;
        if (replacedSocketId && replacedSocketId !== socket.id) {
          const oldSocket = io.sockets.sockets.get(replacedSocketId);
          if (oldSocket) {
            oldSocket.emit('room:closed', { code: room.code, message: 'Your session was resumed in another window.' });
            void oldSocket.leave(room.code);
            delete oldSocket.data.roomCode;
            delete oldSocket.data.team;
          }
        }
        bindSocket(socket, room, seat);
        okAck(ack, { code: room.code, playerId: seat.id, token: seat.token, team: seat.team, state: room.publicView(seat.team) });
        pushRoom(room);
      } catch (e) {
        reject(socket, ack, 'SERVER_ERROR', errorMessage(e));
      }
    });

    socket.on('room:setMode', (payload: { mode?: GameModeId } | undefined, ack?: unknown) => {
      const ctx = context(socket);
      if (!ctx) return reject(socket, ack, 'NOT_IN_ROOM', 'You are not in a room.');
      const result = ctx.room.setMode(ctx.team, payload?.mode);
      if (!result.ok) return reject(socket, ack, result.error?.code ?? 'BAD_MODE', result.error?.message ?? 'Could not change mode.');
      okAck(ack);
      pushRoom(ctx.room);
    });

    socket.on('room:ready', (payload: { ready?: boolean } | undefined, ack?: unknown) => {
      const ctx = context(socket);
      if (!ctx) return reject(socket, ack, 'NOT_IN_ROOM', 'You are not in a room.');
      const result = ctx.room.setReady(ctx.team, Boolean(payload?.ready));
      if (!result.ok) return reject(socket, ack, result.error?.code ?? 'NOT_READY', result.error?.message ?? 'Could not get ready.');
      okAck(ack);
      pushRoom(ctx.room);
    });

    socket.on('room:draftPick', (payload: { cardId?: string } | undefined, ack?: unknown) => {
      const ctx = context(socket);
      if (!ctx) return reject(socket, ack, 'NOT_IN_ROOM', 'You are not in a room.');
      const result = ctx.room.draftPick(ctx.team, payload?.cardId);
      if (!result.ok) return reject(socket, ack, result.error?.code ?? 'BAD_PICK', result.error?.message ?? 'Pick rejected.');
      okAck(ack);
      pushRoom(ctx.room);
    });

    socket.on('room:submitDeck', (payload: { deck?: string[] } | undefined, ack?: unknown) => {
      const ctx = context(socket);
      if (!ctx) return reject(socket, ack, 'NOT_IN_ROOM', 'You are not in a room.');
      const result = ctx.room.submitDeck(ctx.team, payload?.deck);
      if (!result.ok) return reject(socket, ack, result.error?.code ?? 'BAD_DECK', result.error?.message ?? 'Deck rejected.');
      okAck(ack);
      pushRoom(ctx.room);
    });

    socket.on('room:play', (payload: { handIndex?: number; x?: number; y?: number } | undefined, ack?: unknown) => {
      const ctx = context(socket);
      if (!ctx) return reject(socket, ack, 'NOT_IN_ROOM', 'You are not in a room.');
      const result = ctx.room.playCard(ctx.team, payload?.handIndex, payload?.x, payload?.y);
      if (!result.ok) return reject(socket, ack, result.error?.code ?? 'BAD_PLAY', result.error?.message ?? 'Play rejected.');
      okAck(ack, result.data);
      pushRoom(ctx.room);
    });

    socket.on('room:rematch', (_payload: unknown, ack?: unknown) => {
      const ctx = context(socket);
      if (!ctx) return reject(socket, ack, 'NOT_IN_ROOM', 'You are not in a room.');
      const result = ctx.room.rematch(ctx.team);
      if (!result.ok) return reject(socket, ack, result.error?.code ?? 'BAD_PHASE', result.error?.message ?? 'Cannot rematch now.');
      okAck(ack);
      pushRoom(ctx.room);
    });

    socket.on('room:leave', (_payload: unknown, ack?: unknown) => {
      const ctx = context(socket);
      if (!ctx) {
        okAck(ack);
        return;
      }
      const { room, team } = ctx;
      const outcome = room.leave(team);
      void socket.leave(room.code);
      delete socket.data.roomCode;
      delete socket.data.team;
      okAck(ack);
      if (outcome.empty) closeRoom(room, 'Everyone left the room.');
      else pushRoom(room);
    });

    socket.on('disconnect', () => {
      const code = socket.data?.roomCode as string | undefined;
      const team = socket.data?.team as Team | undefined;
      if (!code || (team !== 0 && team !== 1)) return;
      const room = rooms.get(code);
      if (!room) return;
      if (room.disconnect(team, socket.id, Date.now())) {
        pushRoom(room);
      }
    });
  });

  let lastTick = Date.now();
  const timer = setInterval(() => {
    const now = Date.now();
    const dt = Math.min(0.1, Math.max(0.001, (now - lastTick) / 1000));
    lastTick = now;
    for (const room of [...rooms.values()]) {
      try {
        const result = room.tick(dt, now);
        if (result.expired) closeRoom(room, 'That room has expired.');
        else if (result.changed) pushRoom(room);
      } catch (e) {
        console.error(`Room ${room.code} tick failed:`, e);
        closeRoom(room, 'The room closed after a server error.');
      }
    }
  }, tickMs);

  async function close(): Promise<void> {
    clearInterval(timer);
    await new Promise<void>((resolve) => {
      io.close(() => resolve());
    });
  }

  return { app, httpServer, io, rooms, close };
}

export type RoomStatePayload = RoomPublic;
