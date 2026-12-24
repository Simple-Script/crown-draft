import type { GameRoom } from './GameRoom';
import type { RoomSummary } from '../shared/types';

/**
 * Optional Firestore room mirror.
 *
 * The authoritative match lives in memory on the Socket.IO server. When
 * FIREBASE_ROOM_SYNC=true and Application Default Credentials are available
 * (for example on Cloud Run), a sanitized room summary is mirrored to
 * Firestore /rooms/{code}. It contains no resume tokens or drafts.
 */
export class FirestoreRoomMirror {
  private db: import('firebase-admin/firestore').Firestore | null = null;
  private pending = new Map<string, NodeJS.Timeout>();
  private lastWrite = new Map<string, number>();
  private ready = false;

  async init(): Promise<boolean> {
    if (process.env.FIREBASE_ROOM_SYNC !== 'true') return false;
    try {
      const { initializeApp, applicationDefault, getApps } = await import('firebase-admin/app');
      const { getFirestore } = await import('firebase-admin/firestore');
      if (!getApps().length) {
        initializeApp({
          credential: applicationDefault(),
          projectId: process.env.FIREBASE_PROJECT_ID || process.env.GCLOUD_PROJECT,
        });
      }
      this.db = getFirestore();
      this.ready = true;
      console.log('[firebase] Room metadata mirror enabled.');
      return true;
    } catch (e) {
      console.warn('[firebase] Room mirror disabled:', e instanceof Error ? e.message : e);
      this.db = null;
      this.ready = false;
      return false;
    }
  }

  private summary(room: GameRoom): RoomSummary {
    return {
      code: room.code,
      mode: room.mode,
      phase: room.phase,
      hostTeam: room.hostTeam,
      createdAt: room.createdAt,
      expiresAt: room.expiresAt,
      players: room.players.map((p) =>
        p
          ? {
              id: p.id,
              name: p.name,
              team: p.team,
              connected: p.connected,
              ready: p.ready,
              confirmed: p.confirmed,
              deckCount: p.confirmed ? p.deck.length : 0,
            }
          : null,
      ),
    };
  }

  /** Debounced write. Battles tick at 20 Hz, so Firestore is updated at most once every 5 seconds per room. */
  onChange(room: GameRoom): void {
    if (!this.ready || !this.db) return;
    const existing = this.pending.get(room.code);
    if (existing) clearTimeout(existing);
    const last = this.lastWrite.get(room.code) ?? 0;
    const delay = Math.max(250, Math.min(5000, 5000 - (Date.now() - last)));
    const t = setTimeout(() => {
      this.pending.delete(room.code);
      void this.write(room);
    }, delay);
    t.unref?.();
    this.pending.set(room.code, t);
  }

  private async write(room: GameRoom): Promise<void> {
    if (!this.db) return;
    try {
      const { Timestamp } = await import('firebase-admin/firestore');
      this.lastWrite.set(room.code, Date.now());
      await this.db.collection('rooms').doc(room.code).set(
        {
          ...this.summary(room),
          updatedAt: Timestamp.now(),
          expiresAt: Timestamp.fromMillis(room.expiresAt),
        },
        { merge: true },
      );
    } catch (e) {
      console.warn('[firebase] Room mirror write failed:', e instanceof Error ? e.message : e);
    }
  }

  onClose(code: string): void {
    const existing = this.pending.get(code);
    if (existing) {
      clearTimeout(existing);
      this.pending.delete(code);
    }
    this.lastWrite.delete(code);
    if (!this.ready || !this.db) return;
    this.db
      .collection('rooms')
      .doc(code)
      .delete()
      .catch((e: unknown) => console.warn('[firebase] Room mirror delete failed:', e instanceof Error ? e.message : e));
  }
}
