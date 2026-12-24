import { io, type Socket } from 'socket.io-client';
import type { Ack } from '../../shared/types';

/**
 * In local development VITE_SERVER_URL is empty and Vite proxies /socket.io
 * to the multiplayer server on port 8080. In production set VITE_SERVER_URL
 * to the Cloud Run service URL before building for Firebase Hosting.
 */
export const SERVER_URL = (import.meta.env.VITE_SERVER_URL as string | undefined)?.trim() || undefined;

export const socket: Socket = io(SERVER_URL, {
  transports: ['websocket', 'polling'],
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 300,
  reconnectionDelayMax: 2500,
  timeout: 8000,
  autoConnect: true,
});

export function emitAck<T = undefined>(event: string, payload: unknown = {}, timeoutMs = 7000): Promise<Ack<T>> {
  return new Promise((resolve) => {
    if (!socket.connected) {
      resolve({ ok: false, error: { code: 'OFFLINE', message: 'Not connected to the game server.' } });
      return;
    }
    socket.timeout(timeoutMs).emit(event, payload, (timeoutError: Error | null, response: Ack<T>) => {
      if (timeoutError) {
        resolve({ ok: false, error: { code: 'TIMEOUT', message: 'The game server did not respond. Try again.' } });
        return;
      }
      resolve(response ?? { ok: false, error: { code: 'NO_RESPONSE', message: 'No response from the game server.' } });
    });
  });
}
