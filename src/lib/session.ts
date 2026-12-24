import type { Team } from '../../shared/types';

const SESSION_KEY = 'crown-draft-session-v1';
const NAME_KEY = 'crown-draft-name-v1';

export interface StoredSession {
  code: string;
  playerId: string;
  token: string;
  team: Team;
  name: string;
  savedAt: number;
}

export function loadSession(): StoredSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as StoredSession;
    if (!s?.code || !s?.playerId || !s?.token) return null;
    // Sessions older than the room lifetime are useless.
    if (Date.now() - s.savedAt > 31 * 60_000) {
      sessionStorage.removeItem(SESSION_KEY);
      return null;
    }
    return s;
  } catch {
    return null;
  }
}

export function saveSession(session: StoredSession): void {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // Storage can be disabled in strict privacy modes. The live match still works.
  }
}

export function clearSession(): void {
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
}

export function loadName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveName(name: string): void {
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {
    // ignore
  }
}

export function inviteUrl(code: string): string {
  return `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(code)}`;
}

export function setUrlRoom(code: string | null): void {
  try {
    const url = new URL(window.location.href);
    if (code) url.searchParams.set('room', code);
    else url.searchParams.delete('room');
    window.history.replaceState({}, '', url.toString());
  } catch {
    // ignore
  }
}

export function getUrlRoom(): string {
  try {
    return (new URLSearchParams(window.location.search).get('room') ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  } catch {
    return '';
  }
}
