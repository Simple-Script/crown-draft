import { existsSync, readFileSync } from 'node:fs';
import { createGameServer } from './app';
import { FirestoreRoomMirror } from './firebaseSync';
import { DEFAULT_TIMINGS, type RoomTimings } from './GameRoom';

/** Load simple KEY=VALUE pairs from .env without overriding variables already set by the shell. */
function loadDotEnv(): void {
  if (!existsSync('.env')) return;
  for (const line of readFileSync('.env', 'utf8').split(/\r?\n/)) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!match) continue;
    const [, key, raw] = match;
    if (process.env[key] !== undefined) continue;
    let value = raw;
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

loadDotEnv();

function envMs(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

const timings: RoomTimings = {
  pickTimeoutMs: envMs('PICK_TIMEOUT_MS', DEFAULT_TIMINGS.pickTimeoutMs),
  poolPickTimeoutMs: envMs('POOL_PICK_TIMEOUT_MS', DEFAULT_TIMINGS.poolPickTimeoutMs),
  disconnectGraceMs: envMs('DISCONNECT_GRACE_MS', DEFAULT_TIMINGS.disconnectGraceMs),
  roomTtlMs: envMs('ROOM_TTL_MS', DEFAULT_TIMINGS.roomTtlMs),
};

// Local development always uses 8080 (Vite proxies to it). On Cloud Run,
// NODE_ENV=production makes the server honor the platform's PORT variable.
const port = Number(
  process.env.GAME_SERVER_PORT ||
    (process.env.NODE_ENV === 'production' ? process.env.PORT : '') ||
    8080,
);
const mirror = new FirestoreRoomMirror();
await mirror.init();

const server = createGameServer({
  timings,
  onRoomChanged: (room) => mirror.onChange(room),
  onRoomClosed: (code) => mirror.onClose(code),
});

server.httpServer.listen(port, '0.0.0.0', () => {
  console.log(`Crown Draft multiplayer server listening on :${port}`);
  console.log(`Health check: http://127.0.0.1:${port}/health`);
  if (process.env.E2E_TEST_HOOKS === 'true') {
    console.warn('[server] E2E test hooks are ENABLED. Do not use this setting for production.');
  }
});

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[server] ${signal} received, shutting down...`);
  await server.close();
  process.exit(0);
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
