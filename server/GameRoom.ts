import { BattleEngine } from '../shared/engine';
import {
  CARD_MAP,
  LIBRARY,
  MEGA_POOL_SIZE,
  MEGA_SEQUENCE,
  averageElixir,
  getCard,
} from '../shared/cards';
import {
  DECK_SIZE,
  MODE_MAP,
  type Ack,
  type DraftPublic,
  type GameModeId,
  type Phase,
  type PlayerPublic,
  type ResultPublic,
  type RoomPublic,
  type Team,
} from '../shared/types';

export interface RoomTimings {
  /** Multiplayer draft pick time before auto-pick. */
  pickTimeoutMs: number;
  /** Mega Draft pick time before auto-pick. */
  poolPickTimeoutMs: number;
  /** Time a disconnected player keeps their seat before forfeiting. */
  disconnectGraceMs: number;
  /** Absolute lifetime of a room, in milliseconds. */
  roomTtlMs: number;
}

export const DEFAULT_TIMINGS: RoomTimings = {
  pickTimeoutMs: 30_000,
  poolPickTimeoutMs: 20_000,
  disconnectGraceMs: 45_000,
  roomTtlMs: 30 * 60_000,
};

export interface Seat {
  id: string;
  name: string;
  team: Team;
  token: string;
  socketId?: string;
  connected: boolean;
  ready: boolean;
  confirmed: boolean;
  deck: string[];
  disconnectedAt?: number;
  left?: boolean;
}

interface DraftInternal {
  kind: 'triple' | 'mega' | 'mirror';
  round: number;
  offers: [string[][], string[][]];
  picks: [string[], string[]];
  currentPicks: [string | null, string | null];
  pool: string[];
  removed: string[];
  sequence: Team[];
  pickIndex: number;
  poolPicks: { team: Team; cardId: string }[];
  turnTeam?: Team;
  deadline: number;
}

const MODE_IDS = Object.keys(MODE_MAP) as GameModeId[];

function err<T = never>(code: string, message: string): Ack<T> {
  return { ok: false, error: { code, message } };
}

function ok<T = undefined>(data?: T): Ack<T> {
  return { ok: true, data };
}

function normalizeName(name: unknown): string {
  const s = String(name ?? '').replace(/[<>]/g, '').trim().slice(0, 18);
  return s || 'Challenger';
}

/** Server-side room and authoritative match state machine. */
export class GameRoom {
  readonly code: string;
  readonly createdAt: number;
  readonly timings: RoomTimings;
  expiresAt: number;
  mode: GameModeId = 'triple';
  phase: Phase = 'lobby';
  hostTeam: Team = 0;
  players: [Seat | null, Seat | null] = [null, null];
  draft?: DraftInternal;
  engine?: BattleEngine;
  result?: ResultPublic;
  rematchVotes: [boolean, boolean] = [false, false];
  lastActivity: number;

  private rngState: number;

  constructor(code: string, timings: RoomTimings, now = Date.now(), seed = Date.now()) {
    this.code = code;
    this.timings = timings;
    this.createdAt = now;
    this.expiresAt = now + timings.roomTtlMs;
    this.lastActivity = now;
    this.rngState = (seed ^ 0x9e3779b9) >>> 0 || 1;
  }

  // ───────────── Random helpers ─────────────

  private rand(): number {
    this.rngState = (this.rngState + 0x6d2b79f5) >>> 0;
    let t = this.rngState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  private shuffle<T>(input: T[]): T[] {
    const arr = input.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this.rand() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  private randomBalancedDeck(): string[] {
    const troops = LIBRARY.filter((c) => (c.type === 'troop' || c.type === 'building') && (c.target === 'both' || c.target === 'air'));
    const winConditions = LIBRARY.filter((c) => c.target === 'buildings');
    const spells = LIBRARY.filter((c) => c.type === 'spell');
    const chosen: string[] = [];
    const add = (id: string) => {
      if (!chosen.includes(id)) chosen.push(id);
    };
    if (winConditions.length) add(this.shuffle(winConditions)[0].id);
    for (const c of this.shuffle(troops).slice(0, 3)) add(c.id);
    if (spells.length) add(this.shuffle(spells)[0].id);
    for (const c of this.shuffle(LIBRARY)) {
      if (chosen.length >= DECK_SIZE) break;
      add(c.id);
    }
    return this.shuffle(chosen);
  }

  // ───────────── Seats & connection lifecycle ─────────────

  addPlayer(rawName: unknown, id: string, token: string, now = Date.now()): Ack<{ seat: Seat }> {
    if (this.phase !== 'lobby') return err('ROOM_IN_PROGRESS', 'That room is already in a match.');
    const seatIndex: 0 | 1 | null = !this.players[0] ? 0 : !this.players[1] ? 1 : null;
    if (seatIndex === null) return err('ROOM_FULL', 'That room already has two players.');
    const team: Team = seatIndex;
    const seat: Seat = {
      id,
      name: normalizeName(rawName),
      team,
      token,
      connected: true,
      ready: false,
      confirmed: false,
      deck: [],
      disconnectedAt: undefined,
    };
    this.players[seatIndex] = seat;
    if (!this.players[this.hostTeam]) this.hostTeam = team;
    this.lastActivity = now;
    this.expiresAt = Math.max(this.expiresAt, now + Math.min(this.timings.roomTtlMs, 30 * 60_000));
    return ok({ seat });
  }

  getSeat(team: Team): Seat | null {
    return this.players[team];
  }

  findSeatById(id: string): Seat | null {
    return this.players.find((p) => p?.id === id) ?? null;
  }

  resume(
    playerId: string,
    token: string,
    socketId: string,
    now = Date.now(),
  ): Ack<{ seat: Seat; replacedSocketId?: string }> {
    const seat = this.players.find((p) => p && p.id === playerId);
    if (!seat || seat.token !== token || seat.left) return err('INVALID_SESSION', 'That player session is no longer valid.');
    // A valid resume token may take over a stale connection (for example after a
    // network drop where the old socket has not timed out yet). The old socket
    // is unbound by the server, so only one connection can ever control a seat.
    const replacedSocketId = seat.connected && seat.socketId && seat.socketId !== socketId ? seat.socketId : undefined;
    seat.socketId = socketId;
    seat.connected = true;
    seat.disconnectedAt = undefined;
    this.lastActivity = now;
    return ok({ seat, replacedSocketId });
  }

  /** Socket dropped without an explicit leave. Keeps the seat for the reconnect grace period. */
  disconnect(team: Team, socketId: string, now = Date.now()): boolean {
    const seat = this.players[team];
    if (!seat || (seat.socketId && seat.socketId !== socketId)) return false;
    seat.connected = false;
    seat.socketId = undefined;
    seat.disconnectedAt = now;
    this.lastActivity = now;
    return true;
  }

  connectedCount(): number {
    return this.players.filter((p) => p?.connected).length;
  }

  /** Explicitly leave. In a live battle this concedes immediately. */
  leave(team: Team, now = Date.now()): { ok: boolean; empty: boolean } {
    const seat = this.players[team];
    if (!seat) return { ok: false, empty: this.connectedCount() === 0 };
    seat.left = true;
    seat.connected = false;
    seat.socketId = undefined;
    seat.disconnectedAt = now;

    if (this.phase === 'battle' && this.engine && !this.engine.ended) {
      const other = this.players[team === 0 ? 1 : 0];
      if (other) {
        this.engine.declareForfeit(other.team, 'Opponent left the match');
        this.finalizeBattle();
      }
      return { ok: true, empty: false };
    }
    if (this.phase === 'result') {
      return { ok: true, empty: !this.players.some((p) => p && !p.left) };
    }
    // Lobby, deck build, or draft: free the seat and return the other player to the lobby.
    this.players[team] = null;
    const remaining = this.players.find((p): p is Seat => Boolean(p));
    if (!remaining) return { ok: true, empty: true };
    this.resetForWaiting(remaining);
    return { ok: true, empty: false };
  }

  private resetForWaiting(remaining: Seat): void {
    remaining.ready = false;
    remaining.confirmed = false;
    remaining.deck = [];
    this.hostTeam = remaining.team;
    this.phase = 'lobby';
    this.draft = undefined;
    this.engine = undefined;
    this.result = undefined;
    this.rematchVotes = [false, false];
  }

  // ───────────── Lobby actions ─────────────

  setMode(team: Team, mode: unknown): Ack {
    if (this.phase !== 'lobby') return err('BAD_PHASE', 'The mode is locked once the match starts.');
    if (team !== this.hostTeam) return err('NOT_HOST', 'Only the room host can choose the mode.');
    if (!MODE_IDS.includes(mode as GameModeId)) return err('BAD_MODE', 'Unknown game mode.');
    this.mode = mode as GameModeId;
    for (const p of this.players) {
      if (p) p.ready = false;
    }
    this.lastActivity = Date.now();
    return ok();
  }

  setReady(team: Team, ready: boolean, now = Date.now()): Ack {
    if (this.phase !== 'lobby') return err('BAD_PHASE', 'The match is already starting.');
    const seat = this.players[team];
    if (!seat) return err('NO_SEAT', 'You are not in this room.');
    seat.ready = Boolean(ready);
    this.lastActivity = now;
    const bothSeated = Boolean(this.players[0] && this.players[1]);
    const bothConnected = Boolean(this.players[0]?.connected && this.players[1]?.connected);
    const bothReady = Boolean(this.players[0]?.ready && this.players[1]?.ready);
    if (bothSeated && bothReady && bothConnected) {
      this.beginMode(now);
    }
    return ok();
  }

  private beginMode(now: number): void {
    for (const p of this.players) {
      if (!p) continue;
      p.confirmed = false;
      p.deck = [];
      p.ready = false;
    }
    this.result = undefined;
    this.rematchVotes = [false, false];
    this.lastActivity = now;
    if (this.mode === 'random') {
      this.startBattle([this.randomBalancedDeck(), this.randomBalancedDeck()], now);
      return;
    }
    if (this.mode === 'classic') {
      this.phase = 'deckbuild';
      return;
    }
    this.initDraft(now);
  }

  // ───────────── Classic deck builder ─────────────

  submitDeck(team: Team, deckInput: unknown, now = Date.now()): Ack {
    if (this.phase !== 'deckbuild') return err('BAD_PHASE', 'Deck building is not active.');
    const seat = this.players[team];
    if (!seat) return err('NO_SEAT', 'You are not in this room.');
    if (seat.confirmed) return err('DECK_LOCKED', 'Your deck is already confirmed.');
    if (!Array.isArray(deckInput) || deckInput.length !== DECK_SIZE) {
      return err('BAD_DECK', `A deck must contain exactly ${DECK_SIZE} cards.`);
    }
    const deck = deckInput.map(String);
    if (new Set(deck).size !== DECK_SIZE) return err('DUPLICATE_CARD', 'A deck cannot contain duplicate cards.');
    for (const id of deck) {
      const card = CARD_MAP[id];
      if (!card || card.hidden) return err('BAD_CARD', 'That card is not in the library.');
    }
    seat.deck = deck;
    seat.confirmed = true;
    this.lastActivity = now;
    if (this.players[0]?.confirmed && this.players[1]?.confirmed) {
      this.startBattle([this.players[0].deck.slice(), this.players[1].deck.slice()], now);
    }
    return ok();
  }

  // ───────────── Drafts ─────────────

  private initDraft(now: number): void {
    this.phase = 'draft';
    this.result = undefined;
    let draft: DraftInternal;
    if (this.mode === 'mega') {
      const eligible = LIBRARY.filter((c) => !c.megaExcluded);
      const pool = this.shuffle(eligible.map((c) => c.id)).slice(0, MEGA_POOL_SIZE);
      draft = {
        kind: 'mega',
        round: 0,
        offers: [[], []],
        picks: [[], []],
        currentPicks: [null, null],
        pool,
        removed: [],
        sequence: MEGA_SEQUENCE.slice(),
        pickIndex: 0,
        poolPicks: [],
        turnTeam: MEGA_SEQUENCE[0],
        deadline: now + this.timings.poolPickTimeoutMs,
      };
    } else if (this.mode === 'mirror') {
      const ids = this.shuffle(LIBRARY.map((c) => c.id));
      const rounds: string[][] = [];
      for (let r = 0; r < DECK_SIZE; r++) rounds.push(ids.slice(r * 3, r * 3 + 3));
      draft = {
        kind: 'mirror',
        round: 0,
        offers: [rounds, rounds],
        picks: [[], []],
        currentPicks: [null, null],
        pool: [],
        removed: [],
        sequence: [],
        pickIndex: 0,
        poolPicks: [],
        turnTeam: 0,
        deadline: now + this.timings.pickTimeoutMs,
      };
    } else {
      // Triple Draft (also used by Sudden Death and Double Elixir).
      const offers: [string[][], string[][]] = [[], []];
      for (const team of [0, 1] as Team[]) {
        const ids = this.shuffle(LIBRARY.map((c) => c.id));
        for (let r = 0; r < DECK_SIZE; r++) offers[team].push(ids.slice(r * 3, r * 3 + 3));
      }
      draft = {
        kind: 'triple',
        round: 0,
        offers,
        picks: [[], []],
        currentPicks: [null, null],
        pool: [],
        removed: [],
        sequence: [],
        pickIndex: 0,
        poolPicks: [],
        deadline: now + this.timings.pickTimeoutMs,
      };
    }
    this.draft = draft;
  }

  draftPick(team: Team, cardId: unknown, now = Date.now()): Ack {
    if (this.phase !== 'draft' || !this.draft) return err('BAD_PHASE', 'No draft is active.');
    const id = String(cardId ?? '');
    const draft = this.draft;

    if (draft.kind === 'triple') {
      if (draft.round >= DECK_SIZE) return err('DRAFT_DONE', 'The draft is already complete.');
      if (draft.currentPicks[team] !== null) return err('ALREADY_PICKED', 'You already locked in this round.');
      if (!draft.offers[team][draft.round]?.includes(id)) return err('NOT_OFFERED', 'That card is not in your offers.');
      draft.currentPicks[team] = id;
      this.lastActivity = now;
      if (draft.currentPicks[0] !== null && draft.currentPicks[1] !== null) {
        (draft.picks[0] as string[]).push(draft.currentPicks[0]);
        (draft.picks[1] as string[]).push(draft.currentPicks[1]);
        draft.currentPicks = [null, null];
        draft.round += 1;
        if (draft.round >= DECK_SIZE) {
          this.startBattle([draft.picks[0].slice(), draft.picks[1].slice()], now);
        } else {
          draft.deadline = now + this.timings.pickTimeoutMs;
        }
      }
      return ok();
    }

    if (draft.kind === 'mirror') {
      if (draft.round >= DECK_SIZE) return err('DRAFT_DONE', 'The draft is already complete.');
      if (draft.turnTeam !== team) return err('NOT_YOUR_TURN', 'Wait for your opponent to pick.');
      if (!draft.offers[0][draft.round]?.includes(id)) return err('NOT_OFFERED', 'That card is not in the offers.');
      draft.picks[0].push(id);
      draft.picks[1].push(id);
      draft.round += 1;
      this.lastActivity = now;
      if (draft.round >= DECK_SIZE) {
        this.startBattle([draft.picks[0].slice(), draft.picks[1].slice()], now);
      } else {
        draft.turnTeam = team === 0 ? 1 : 0;
        draft.deadline = now + this.timings.pickTimeoutMs;
      }
      return ok();
    }

    // Mega Draft
    if (draft.pickIndex >= draft.sequence.length) return err('DRAFT_DONE', 'The draft is already complete.');
    if (draft.turnTeam !== team) return err('NOT_YOUR_TURN', 'Wait for your opponent to pick.');
    if (!draft.pool.includes(id)) return err('NOT_IN_POOL', 'That card is no longer available.');
    draft.pool = draft.pool.filter((c) => c !== id);
    draft.removed.push(id);
    draft.picks[team].push(id);
    draft.poolPicks.push({ team, cardId: id });
    draft.pickIndex += 1;
    this.lastActivity = now;
    if (draft.pickIndex >= draft.sequence.length) {
      this.startBattle([draft.picks[0].slice(), draft.picks[1].slice()], now);
    } else {
      draft.turnTeam = draft.sequence[draft.pickIndex];
      draft.deadline = now + this.timings.poolPickTimeoutMs;
    }
    return ok();
  }

  private autoPick(team: Team, now: number): void {
    const draft = this.draft;
    if (!draft) return;
    if (draft.kind === 'triple') {
      const offers = draft.offers[team][draft.round];
      if (!offers?.length) return;
      this.draftPick(team, offers[Math.floor(this.rand() * offers.length)], now);
    } else if (draft.kind === 'mirror') {
      const offers = draft.offers[0][draft.round];
      if (!offers?.length) return;
      this.draftPick(team, offers[Math.floor(this.rand() * offers.length)], now);
    } else if (draft.kind === 'mega') {
      if (!draft.pool.length) return;
      this.draftPick(team, draft.pool[Math.floor(this.rand() * draft.pool.length)], now);
    }
  }

  // ───────────── Battle lifecycle ─────────────

  private startBattle(decks: [string[], string[]], now: number): void {
    const seed = Math.floor(this.rand() * 0xffffffff) || 1;
    this.engine = new BattleEngine({ mode: this.mode, decks, seed });
    this.phase = 'battle';
    this.draft = undefined;
    this.result = undefined;
    this.rematchVotes = [false, false];
    this.lastActivity = now;
    if (this.players[0]) this.players[0].deck = decks[0].slice();
    if (this.players[1]) this.players[1].deck = decks[1].slice();
  }

  playCard(team: Team, handIndex: unknown, x: unknown, y: unknown): Ack<{ cardId: string }> {
    if (this.phase !== 'battle' || !this.engine) return err('BAD_PHASE', 'No battle is active.');
    const seat = this.players[team];
    if (!seat) return err('NO_SEAT', 'You are not in this battle.');
    if (!seat.connected) return err('OFFLINE', 'Reconnect before playing cards.');
    return this.engine.playCard(team, Number(handIndex), Number(x), Number(y));
  }

  forfeit(team: Team, reason = 'Opponent disconnected'): void {
    if (this.phase !== 'battle' || !this.engine || this.engine.ended) return;
    const other: Team = team === 0 ? 1 : 0;
    this.engine.declareForfeit(other, reason);
    this.finalizeBattle();
  }

  private finalizeBattle(): void {
    if (!this.engine || !this.engine.ended) return;
    this.phase = 'result';
    this.result = {
      winner: this.engine.winner ?? 'draw',
      reason: this.engine.reason ?? 'Match ended',
      crowns: [this.engine.crowns[0], this.engine.crowns[1]],
    };
    this.rematchVotes = [false, false];
    this.lastActivity = Date.now();
  }

  rematch(team: Team): Ack {
    if (this.phase !== 'result') return err('BAD_PHASE', 'Finish the current battle before rematching.');
    const seat = this.players[team];
    if (!seat || seat.left) return err('NO_SEAT', 'You are not in this room.');
    this.rematchVotes[team] = true;
    const other = this.players[team === 0 ? 1 : 0];
    if (this.rematchVotes[0] && this.rematchVotes[1] && other && !other.left) {
      for (const p of this.players) {
        if (!p) continue;
        p.ready = false;
        p.confirmed = false;
        p.deck = [];
      }
      this.phase = 'lobby';
      this.engine = undefined;
      this.result = undefined;
      this.draft = undefined;
      this.rematchVotes = [false, false];
      this.lastActivity = Date.now();
    }
    return ok();
  }

  // ───────────── Per-tick work ─────────────

  tick(dt: number, now: number): { expired?: boolean; changed: boolean } {
    if (now >= this.expiresAt) return { expired: true, changed: false };
    let changed = false;

    // Disconnect grace handling (not used for explicit leaves in result screens).
    for (const team of [0, 1] as Team[]) {
      const seat = this.players[team];
      if (!seat || seat.connected || seat.disconnectedAt === undefined) continue;
      if (now - seat.disconnectedAt < this.timings.disconnectGraceMs) continue;

      if (this.phase === 'battle' && this.engine) {
        this.forfeit(team, 'Opponent disconnected');
        seat.disconnectedAt = now; // don't re-trigger
        changed = true;
      } else if (this.phase === 'lobby' || this.phase === 'deckbuild' || this.phase === 'draft') {
        this.players[team] = null;
        const remaining = this.players.find((p): p is Seat => Boolean(p));
        if (!remaining) return { expired: true, changed: true };
        this.resetForWaiting(remaining);
        changed = true;
      }
    }

    if (this.phase === 'draft' && this.draft) {
      if (now >= this.draft.deadline) {
        if (this.draft.kind === 'triple') {
          if (this.draft.currentPicks[0] === null) this.autoPick(0, now);
          if (this.phase === 'draft' && this.draft?.kind === 'triple' && this.draft.currentPicks[1] === null) {
            this.autoPick(1, now);
          }
        } else if (this.draft.turnTeam !== undefined) {
          this.autoPick(this.draft.turnTeam, now);
        }
        changed = true;
      }
    }

    if (this.phase === 'battle' && this.engine) {
      // Pause the simulation while a seat is reconnecting. This keeps both
      // clients synchronized and avoids punishing a short network drop.
      const bothConnected = Boolean(this.players[0]?.connected && this.players[1]?.connected);
      if (!this.engine.ended && bothConnected) this.engine.step(dt);
      if (this.engine.ended) {
        this.finalizeBattle();
      }
      changed = true;
    }
    return { changed };
  }

  // ───────────── Public view (sanitized per player) ─────────────

  private publicPlayer(seat: Seat | null, revealDeck: boolean): PlayerPublic | null {
    if (!seat) return null;
    const view: PlayerPublic = {
      id: seat.id,
      name: seat.name,
      team: seat.team,
      connected: seat.connected,
      ready: seat.ready,
      confirmed: seat.confirmed,
      deckCount: seat.confirmed ? seat.deck.length : 0,
    };
    if (revealDeck) view.deck = seat.deck.slice();
    return view;
  }

  private publicDraft(team: Team): DraftPublic | undefined {
    const d = this.draft;
    if (!d || this.phase !== 'draft') return undefined;
    const other: Team = team === 0 ? 1 : 0;
    const base = {
      round: d.round,
      totalRounds: DECK_SIZE,
      picks: [d.picks[0].slice(), d.picks[1].slice()] as [string[], string[]],
      deadline: d.deadline,
    };
    if (d.kind === 'triple') {
      const youPicked = d.currentPicks[team] !== null;
      const opponentPicked = d.currentPicks[other] !== null;
      const revealed: [string | null, string | null] = [null, null];
      revealed[team] = d.currentPicks[team];
      if (youPicked && opponentPicked) revealed[other] = d.currentPicks[other];
      return {
        ...base,
        kind: 'triple',
        yourOffers: d.offers[team],
        opponentOffers: d.offers[other],
        removed: [],
        revealedCurrent: revealed,
        youPicked,
        opponentPicked,
        yourTurn: !youPicked,
      };
    }
    if (d.kind === 'mirror') {
      return {
        ...base,
        kind: 'mirror',
        yourOffers: d.offers[0],
        opponentOffers: d.offers[0],
        removed: [],
        revealedCurrent: [null, null],
        turnTeam: d.turnTeam,
        yourTurn: d.turnTeam === team,
        youPicked: false,
        opponentPicked: false,
      };
    }
    return {
      ...base,
      kind: 'mega',
      yourOffers: null,
      opponentOffers: null,
      pool: d.pool.slice(),
      removed: d.removed.slice(),
      revealedCurrent: [null, null],
      turnTeam: d.turnTeam,
      sequence: d.sequence.slice(),
      poolPick: d.poolPicks.map((p) => ({ ...p })),
      yourTurn: d.turnTeam === team,
      youPicked: false,
      opponentPicked: false,
    };
  }

  publicView(team: Team): RoomPublic {
    const revealDeck = this.phase === 'result';
    return {
      code: this.code,
      mode: this.mode,
      phase: this.phase,
      hostTeam: this.hostTeam,
      players: [this.publicPlayer(this.players[0], revealDeck), this.publicPlayer(this.players[1], revealDeck)],
      yourTeam: team,
      createdAt: this.createdAt,
      expiresAt: this.expiresAt,
      draft: this.publicDraft(team),
      battle: this.phase === 'battle' || this.phase === 'result' ? this.engine?.snapshot() : undefined,
      result: this.result ? { ...this.result, crowns: [this.result.crowns[0], this.result.crowns[1]] } : undefined,
      rematchVotes: [this.rematchVotes[0], this.rematchVotes[1]],
    };
  }

  debugDeckSummary(): { team: Team; count: number; avg: number }[] {
    return ([0, 1] as Team[]).map((team) => {
      const seat = this.players[team];
      const deck = seat?.deck ?? this.draft?.picks[team] ?? [];
      return { team, count: deck.length, avg: Number(averageElixir(deck).toFixed(2)) };
    });
  }
}

export { normalizeName };
