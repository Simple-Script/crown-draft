import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { io as createClient, type Socket } from 'socket.io-client';
import { createGameServer, type GameServer } from '../server/app';
import type { RoomTimings } from '../server/GameRoom';
import { CARD_MAP, LIBRARY, MEGA_SEQUENCE } from '../shared/cards';
import type { Ack, GameModeId, RoomPublic, Team } from '../shared/types';

interface JoinData {
  code: string;
  playerId: string;
  token: string;
  team: Team;
  state: RoomPublic;
}

interface TestEnv {
  gs: GameServer;
  url: string;
  clients: TestClient[];
}

const envs: TestEnv[] = [];
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

afterEach(async () => {
  for (const env of envs.reverse()) {
    for (const client of env.clients) client.close();
    await env.gs.close();
  }
  envs.length = 0;
});

async function boot(timings: Partial<RoomTimings> = {}): Promise<TestEnv> {
  const gs = createGameServer({
    tickMs: 20,
    timings: {
      pickTimeoutMs: 600_000,
      poolPickTimeoutMs: 600_000,
      disconnectGraceMs: 60_000,
      roomTtlMs: 600_000,
      ...timings,
    },
  });
  await new Promise<void>((resolve) => gs.httpServer.listen(0, '127.0.0.1', resolve));
  const port = (gs.httpServer.address() as AddressInfo).port;
  const env: TestEnv = { gs, url: `http://127.0.0.1:${port}`, clients: [] };
  envs.push(env);
  return env;
}

async function waitFor<T>(fn: () => T | undefined | false | null, label: string, timeout = 4000): Promise<T> {
  const start = Date.now();
  for (;;) {
    const value = fn();
    if (value) return value;
    if (Date.now() - start > timeout) throw new Error(`Timed out after ${timeout}ms waiting for: ${label}`);
    await sleep(12);
  }
}

class TestClient {
  socket: Socket;
  state: RoomPublic | null = null;
  code = '';
  playerId = '';
  token = '';
  team: Team = 0;
  closed: { code?: string; message?: string } | null = null;

  private constructor(url: string) {
    this.socket = createClient(url, {
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
      autoConnect: false,
    });
    this.socket.on('room:state', (state: RoomPublic) => {
      this.state = state;
    });
    this.socket.on('room:closed', (payload: { code?: string; message?: string }) => {
      this.closed = payload;
    });
  }

  static async connect(env: TestEnv): Promise<TestClient> {
    const client = new TestClient(env.url);
    env.clients.push(client);
    await new Promise<void>((resolve, reject) => {
      client.socket.once('connect', () => resolve());
      client.socket.once('connect_error', (err) => reject(err));
      client.socket.connect();
    });
    return client;
  }

  send<T = undefined>(event: string, payload: unknown = {}): Promise<Ack<T>> {
    return new Promise((resolve) => {
      this.socket.timeout(5000).emit(event, payload, (err: Error | null, res: Ack<T>) => {
        if (err) resolve({ ok: false, error: { code: 'TIMEOUT', message: 'Test client timed out' } });
        else resolve(res);
      });
    });
  }

  private absorb(data: JoinData): JoinData {
    this.code = data.code;
    this.playerId = data.playerId;
    this.token = data.token;
    this.team = data.team;
    this.state = data.state;
    return data;
  }

  async create(name: string): Promise<JoinData> {
    const res = await this.send<JoinData>('room:create', { name });
    expect(res.ok, JSON.stringify(res.error)).toBe(true);
    return this.absorb(res.data!);
  }

  async join(code: string, name: string): Promise<Ack<JoinData>> {
    const res = await this.send<JoinData>('room:join', { code, name });
    if (res.ok && res.data) this.absorb(res.data);
    return res;
  }

  async resume(saved: { code: string; playerId: string; token: string }): Promise<Ack<JoinData>> {
    const res = await this.send<JoinData>('room:resume', saved);
    if (res.ok && res.data) this.absorb(res.data);
    return res;
  }

  close(): void {
    this.socket.removeAllListeners();
    this.socket.disconnect();
  }
}

async function startMatch(env: TestEnv, mode: GameModeId): Promise<{ host: TestClient; guest: TestClient }> {
  const host = await TestClient.connect(env);
  await host.create('Alice');
  const guest = await TestClient.connect(env);
  const joined = await guest.join(host.code, 'Bob');
  expect(joined.ok, JSON.stringify(joined.error)).toBe(true);

  const modeRes = await host.send('room:setMode', { mode });
  expect(modeRes.ok, JSON.stringify(modeRes.error)).toBe(true);
  await waitFor(() => host.state?.mode === mode && guest.state?.mode === mode, 'mode update');

  expect((await host.send('room:ready', { ready: true })).ok).toBe(true);
  expect((await guest.send('room:ready', { ready: true })).ok).toBe(true);
  return { host, guest };
}

const DECK_A = ['knight', 'archers', 'goblins', 'spear_goblins', 'skeletons', 'cannon', 'arrows', 'zap'];
const DECK_B = ['musketeer', 'mini_pekka', 'valkyrie', 'fireball', 'hog_rider', 'baby_dragon', 'bomber', 'the_log'];
const DECK_HOG = ['hog_rider', 'knight', 'archers', 'goblins', 'skeletons', 'cannon', 'arrows', 'zap'];
const DECK_FIRE = ['fireball', 'knight', 'archers', 'goblins', 'skeletons', 'cannon', 'arrows', 'zap'];

async function startClassicBattle(
  env: TestEnv,
  hostDeck: string[] = DECK_A,
  guestDeck: string[] = DECK_B,
): Promise<{ host: TestClient; guest: TestClient }> {
  const { host, guest } = await startMatch(env, 'classic');
  await waitFor(() => host.state?.phase === 'deckbuild' && guest.state?.phase === 'deckbuild', 'deckbuild phase');
  expect((await host.send('room:submitDeck', { deck: hostDeck })).ok).toBe(true);
  expect((await guest.send('room:submitDeck', { deck: guestDeck })).ok).toBe(true);
  await waitFor(() => host.state?.phase === 'battle' && guest.state?.phase === 'battle', 'battle phase');
  return { host, guest };
}

describe('private rooms', () => {
  it('serves health, creates rooms, joins by code, enforces capacity and isolation, and keeps tokens private', async () => {
    const env = await boot();
    const health = (await (await fetch(`${env.url}/health`)).json()) as { ok: boolean; rooms: number };
    expect(health.ok).toBe(true);

    const host = await TestClient.connect(env);
    const created = await host.create('  Alice  ');
    expect(created.code).toMatch(/^[A-Z2-9]{5}$/);
    expect(created.team).toBe(0);
    expect(host.state?.phase).toBe('lobby');
    expect(host.state?.hostTeam).toBe(0);
    expect(host.state?.players[0]?.name).toBe('Alice');

    const guest = await TestClient.connect(env);
    const joined = await guest.join(created.code.toLowerCase(), 'Bob');
    expect(joined.ok, JSON.stringify(joined.error)).toBe(true);
    expect(joined.data?.team).toBe(1);
    await waitFor(() => host.state?.players[1]?.name === 'Bob', 'host sees guest');
    expect(guest.state?.players[0]?.name).toBe('Alice');
    expect(guest.state?.hostTeam).toBe(0);

    // A third player cannot take a seat or spectate the room.
    const third = await TestClient.connect(env);
    const full = await third.join(created.code, 'Eve');
    expect(full.ok).toBe(false);
    expect(full.error?.code).toBe('ROOM_FULL');
    expect(third.state).toBeNull();

    // Unknown rooms are rejected.
    const missingCode = created.code === 'WWWWW' ? 'QQQQQ' : 'WWWWW';
    expect((await third.join(missingCode, 'Eve')).error?.code).toBe('ROOM_NOT_FOUND');

    // Only the host can pick the mode.
    expect((await guest.send('room:setMode', { mode: 'mega' })).error?.code).toBe('NOT_HOST');
    expect((await host.send('room:setMode', { mode: 'not-a-mode' })).error?.code).toBe('BAD_MODE');
    expect((await host.send('room:setMode', { mode: 'mega' })).ok).toBe(true);
    await waitFor(() => host.state?.mode === 'mega' && guest.state?.mode === 'mega', 'mode broadcast');

    // Public state never exposes resume tokens.
    expect(JSON.stringify(host.state)).not.toContain(host.token);
    expect(JSON.stringify(guest.state)).not.toContain(guest.token);
    expect(JSON.stringify(host.state)).not.toContain(guest.token);

    // Private match isolation: a second room has completely separate players and state.
    const otherHost = await TestClient.connect(env);
    const other = await otherHost.create('OtherHost');
    expect(other.code).not.toBe(created.code);
    const otherGuest = await TestClient.connect(env);
    expect((await otherGuest.join(other.code, 'OtherGuest')).ok).toBe(true);

    await sleep(240);
    expect(host.state?.players[0]?.name).toBe('Alice');
    expect(host.state?.players[1]?.name).toBe('Bob');
    expect(host.state?.players[0]?.id).toBe(host.playerId);
    expect(host.state?.players[0]?.id).not.toBe(otherHost.playerId);
    expect(otherHost.state?.players[1]?.name).toBe('OtherGuest');
    expect(otherHost.state?.players[0]?.name).toBe('OtherHost');
    expect(otherHost.state?.mode).toBe('triple');
    expect(guest.state?.mode).toBe('mega');
    expect(env.gs.rooms.size).toBe(2);

    // A wrong resume token cannot steal a seat.
    const thief = await TestClient.connect(env);
    const stolen = await thief.resume({ code: created.code, playerId: host.playerId, token: 'not-the-token' });
    expect(stolen.ok).toBe(false);
    expect(stolen.error?.code).toBe('INVALID_SESSION');
    expect(thief.state).toBeNull();
  });

  it('expires rooms and notifies connected players', async () => {
    const env = await boot({ roomTtlMs: 160 });
    const host = await TestClient.connect(env);
    await host.create('Solo');
    await waitFor(() => host.closed?.code === host.code, 'room closed event', 2500);
    expect(env.gs.rooms.has(host.code)).toBe(false);
    expect(host.closed?.message).toMatch(/expired/i);
  });
});

describe('Triple Draft', () => {
  it('runs 8 synchronized rounds, hides the opponent pick until both lock in, and builds valid decks', async () => {
    const env = await boot();
    const { host, guest } = await startMatch(env, 'triple');
    await waitFor(() => host.state?.phase === 'draft' && guest.state?.phase === 'draft', 'draft phase');

    const hostPicks: string[] = [];
    const guestPicks: string[] = [];

    for (let round = 0; round < 8; round++) {
      await waitFor(
        () => host.state?.phase === 'draft' && guest.state?.phase === 'draft' && host.state.draft?.round === round && guest.state.draft?.round === round,
        `draft round ${round + 1}`,
      );
      const hd = host.state!.draft!;
      const gd = guest.state!.draft!;
      expect(hd.kind).toBe('triple');
      expect(hd.totalRounds).toBe(8);
      expect(hd.yourOffers?.[round]).toHaveLength(3);
      expect(gd.yourOffers?.[round]).toHaveLength(3);
      // Both players see the same draft boards: each player's offers match the opponent's view.
      expect(hd.yourOffers).toEqual(gd.opponentOffers);
      expect(gd.yourOffers).toEqual(hd.opponentOffers);
      for (const id of hd.yourOffers?.[round] ?? []) expect(CARD_MAP[id]).toBeTruthy();

      const hOffer = hd.yourOffers![round];
      const gOffer = gd.yourOffers![round];
      const hPick = hOffer[round % 3];
      const gPick = gOffer[(round + 1) % 3];

      // A card that was not offered cannot be picked.
      const notOffered = LIBRARY.find((c) => !hOffer.includes(c.id))!.id;
      expect((await host.send('room:draftPick', { cardId: notOffered })).error?.code).toBe('NOT_OFFERED');

      // Host locks in. The opponent must not learn which card was taken yet.
      expect((await host.send('room:draftPick', { cardId: hPick })).ok).toBe(true);
      await waitFor(
        () => host.state?.draft?.youPicked === true && guest.state?.draft?.opponentPicked === true && guest.state?.phase === 'draft',
        `host locked round ${round + 1}`,
      );
      expect(host.state!.draft!.revealedCurrent[0]).toBe(hPick);
      expect(guest.state!.draft!.revealedCurrent[0]).toBeNull();
      expect(guest.state!.draft!.revealedCurrent[1]).toBeNull();
      expect(guest.state!.draft!.picks[0]).toHaveLength(round);

      // A second pick in the same round is rejected.
      expect((await host.send('room:draftPick', { cardId: hOffer[(round + 1) % 3] })).error?.code).toBe('ALREADY_PICKED');

      // Guest locks in; both decks receive one card and the round advances (or battle starts).
      expect((await guest.send('room:draftPick', { cardId: gPick })).ok).toBe(true);
      hostPicks.push(hPick);
      guestPicks.push(gPick);

      if (round < 7) {
        await waitFor(
          () => host.state?.phase === 'draft' && guest.state?.phase === 'draft' && host.state.draft?.round === round + 1 && guest.state.draft?.round === round + 1,
          `advance after round ${round + 1}`,
        );
        expect(host.state!.draft!.picks[0]).toEqual(hostPicks);
        expect(host.state!.draft!.picks[1]).toEqual(guestPicks);
        expect(guest.state!.draft!.picks[0]).toEqual(hostPicks);
        expect(guest.state!.draft!.picks[1]).toEqual(guestPicks);
      }
    }

    await waitFor(() => host.state?.phase === 'battle' && guest.state?.phase === 'battle', 'battle after draft');
    expect(new Set(hostPicks).size).toBe(8);
    expect(new Set(guestPicks).size).toBe(8);
    for (const id of [...hostPicks, ...guestPicks]) expect(CARD_MAP[id]?.hidden).not.toBe(true);

    const room = env.gs.rooms.get(host.code)!;
    expect(room.phase).toBe('battle');
    expect(room.players[0]?.deck).toEqual(hostPicks);
    expect(room.players[1]?.deck).toEqual(guestPicks);

    const hb = host.state!.battle!;
    const gb = guest.state!.battle!;
    expect(hb.hand[0]).toHaveLength(4);
    expect(hb.hand[1]).toHaveLength(4);
    expect(hb.hand[0]).toEqual(hostPicks.slice(0, 4));
    expect(hb.hand[1]).toEqual(guestPicks.slice(0, 4));
    expect(hb.nextCard[0]).toBe(hostPicks[4]);
    expect(hb.nextCard[1]).toBe(guestPicks[4]);
    expect(hb.elixir[0]).toBeGreaterThanOrEqual(5);
    expect(gb.towers.map((t) => t.id)).toEqual(hb.towers.map((t) => t.id));
    expect(gb.units).toHaveLength(0);
    expect(host.state!.draft).toBeUndefined();
  });
});

describe('Mega Draft', () => {
  it('drafts from one shared 36-card pool in snake order with counter-picks', async () => {
    const env = await boot();
    const { host, guest } = await startMatch(env, 'mega');
    await waitFor(() => host.state?.phase === 'draft' && guest.state?.phase === 'draft', 'mega draft phase');

    const initialPool = host.state!.draft!.pool!;
    expect(initialPool).toHaveLength(36);
    expect(new Set(initialPool).size).toBe(36);
    expect(guest.state!.draft!.pool).toEqual(initialPool);
    for (const id of initialPool) {
      expect(CARD_MAP[id]).toBeTruthy();
      expect(CARD_MAP[id].hidden).not.toBe(true);
    }
    expect(host.state!.draft!.kind).toBe('mega');
    expect(host.state!.draft!.yourOffers).toBeNull();
    expect(host.state!.draft!.sequence).toEqual(MEGA_SEQUENCE);
    expect(host.state!.draft!.turnTeam).toBe(0);
    expect(host.state!.draft!.yourTurn).toBe(true);
    expect(guest.state!.draft!.yourTurn).toBe(false);

    const picksByTeam: [string[], string[]] = [[], []];
    const allPicks: { team: Team; cardId: string }[] = [];

    for (let n = 0; n < 16; n++) {
      await waitFor(
        () => host.state?.draft?.removed?.length === n && guest.state?.draft?.removed?.length === n,
        `mega pool state before pick ${n + 1}`,
      );
      const hd = host.state!.draft!;
      const gd = guest.state!.draft!;
      expect(hd.pool).toEqual(gd.pool);
      expect(hd.pool).toHaveLength(36 - n);
      expect(hd.turnTeam).toBe(MEGA_SEQUENCE[n]);
      expect(hd.poolPick?.map((p) => p.cardId)).toEqual(allPicks.map((p) => p.cardId));

      const active: Team = hd.turnTeam!;
      const activeClient = active === 0 ? host : guest;
      const waitingClient = active === 0 ? guest : host;
      const cardId = hd.pool![n % 3]; // vary the index so the pool is not simply consumed in order

      if (n === 0 || n === 3) {
        const wrongTurn = await waitingClient.send('room:draftPick', { cardId });
        expect(wrongTurn.ok).toBe(false);
        expect(wrongTurn.error?.code).toBe('NOT_YOUR_TURN');
      }
      if (n === 1) {
        expect((await activeClient.send('room:draftPick', { cardId: 'not-in-the-pool' })).error?.code).toBe('NOT_IN_POOL');
      }

      const res = await activeClient.send('room:draftPick', { cardId });
      expect(res.ok, JSON.stringify(res.error)).toBe(true);
      picksByTeam[active].push(cardId);
      allPicks.push({ team: active, cardId });

      if (n < 15) {
        await waitFor(
          () => host.state?.draft?.removed?.length === n + 1 && guest.state?.draft?.removed?.length === n + 1,
          `mega pick ${n + 1} broadcast`,
        );
        expect(host.state!.draft!.pool).not.toContain(cardId);
        expect(host.state!.draft!.removed).toEqual(allPicks.map((p) => p.cardId));
        expect(host.state!.draft!.pool).toEqual(guest.state!.draft!.pool);
        expect(host.state!.draft!.turnTeam).toBe(MEGA_SEQUENCE[n + 1]);
      }
    }

    await waitFor(() => host.state?.phase === 'battle' && guest.state?.phase === 'battle', 'mega battle');
    expect(picksByTeam[0]).toHaveLength(8);
    expect(picksByTeam[1]).toHaveLength(8);
    expect(new Set([...picksByTeam[0], ...picksByTeam[1]]).size).toBe(16); // no card can be taken twice

    const room = env.gs.rooms.get(host.code)!;
    expect(room.players[0]?.deck).toEqual(picksByTeam[0]);
    expect(room.players[1]?.deck).toEqual(picksByTeam[1]);
    expect(host.state!.battle!.hand[0]).toEqual(picksByTeam[0].slice(0, 4));
    expect(host.state!.battle!.hand[1]).toEqual(picksByTeam[1].slice(0, 4));
    expect(host.state!.battle!.towers).toHaveLength(6);
  });
});

describe('Classic 1v1 deck building', () => {
  it('validates decks, starts when both confirm, and gives each player their exact hand', async () => {
    const env = await boot();
    const { host, guest } = await startMatch(env, 'classic');
    await waitFor(() => host.state?.phase === 'deckbuild' && guest.state?.phase === 'deckbuild', 'deckbuild phase');

    expect((await host.send('room:submitDeck', { deck: DECK_A.slice(0, 7) })).error?.code).toBe('BAD_DECK');
    expect((await host.send('room:submitDeck', { deck: [...DECK_A.slice(0, 7), DECK_A[0]] })).error?.code).toBe('DUPLICATE_CARD');
    expect((await host.send('room:submitDeck', { deck: [...DECK_A.slice(0, 7), 'barbarian'] })).error?.code).toBe('BAD_CARD');
    expect((await host.send('room:submitDeck', { deck: [...DECK_A.slice(0, 7), 'not-a-card'] })).error?.code).toBe('BAD_CARD');
    expect((await host.send('room:submitDeck', { deck: 'nope' })).error?.code).toBe('BAD_DECK');

    expect((await host.send('room:submitDeck', { deck: DECK_A })).ok).toBe(true);
    await waitFor(() => host.state?.players[0]?.confirmed === true && guest.state?.players[0]?.confirmed === true, 'host confirmed');
    expect(host.state?.phase).toBe('deckbuild');
    expect(guest.state?.players[1]?.confirmed).toBe(false);
    expect((await host.send('room:submitDeck', { deck: DECK_B })).error?.code).toBe('DECK_LOCKED');
    expect(host.state?.players[0]?.deck).toBeUndefined(); // decks stay hidden until the result screen

    expect((await guest.send('room:submitDeck', { deck: DECK_B })).ok).toBe(true);
    await waitFor(() => host.state?.phase === 'battle' && guest.state?.phase === 'battle', 'classic battle');

    const room = env.gs.rooms.get(host.code)!;
    expect(room.players[0]?.deck).toEqual(DECK_A);
    expect(room.players[1]?.deck).toEqual(DECK_B);
    const hb = host.state!.battle!;
    expect(hb.hand[0]).toEqual(DECK_A.slice(0, 4));
    expect(hb.nextCard[0]).toBe(DECK_A[4]);
    expect(hb.hand[1]).toEqual(DECK_B.slice(0, 4));
    expect(hb.nextCard[1]).toBe(DECK_B[4]);
    expect(hb.elixir[0]).toBeGreaterThanOrEqual(5);
    expect(hb.elixir[1]).toBeGreaterThanOrEqual(5);
    expect(hb.towers).toHaveLength(6);
  });
});

describe('other draft variations', () => {
  it('Mirror Draft alternates picks and gives both players the same deck', async () => {
    const env = await boot();
    const { host, guest } = await startMatch(env, 'mirror');
    await waitFor(() => host.state?.phase === 'draft' && guest.state?.phase === 'draft', 'mirror draft phase');

    for (let round = 0; round < 8; round++) {
      await waitFor(() => host.state?.draft?.round === round && guest.state?.draft?.round === round, `mirror round ${round + 1}`);
      const hd = host.state!.draft!;
      const gd = guest.state!.draft!;
      expect(hd.kind).toBe('mirror');
      expect(hd.yourOffers?.[round]).toEqual(gd.yourOffers?.[round]);
      expect(hd.opponentOffers?.[round]).toEqual(gd.yourOffers?.[round]);
      expect(hd.turnTeam).toBe((round % 2) as Team);
      expect(hd.yourTurn).toBe(round % 2 === 0);
      expect(gd.yourTurn).toBe(round % 2 === 1);
      const active = hd.turnTeam === 0 ? host : guest;
      const waiting = active === host ? guest : host;
      const pick = hd.yourOffers![round][round % 3];

      expect((await waiting.send('room:draftPick', { cardId: pick })).error?.code).toBe('NOT_YOUR_TURN');
      expect((await active.send('room:draftPick', { cardId: pick })).ok).toBe(true);
      if (round < 7) {
        await waitFor(() => host.state?.draft?.round === round + 1 && guest.state?.draft?.round === round + 1, `mirror advance ${round + 1}`);
        expect(host.state!.draft!.picks[0]).toEqual(host.state!.draft!.picks[1]);
        expect(host.state!.draft!.picks[0]).toHaveLength(round + 1);
        expect(guest.state!.draft!.picks[0]).toEqual(host.state!.draft!.picks[0]);
      }
    }

    await waitFor(() => host.state?.phase === 'battle' && guest.state?.phase === 'battle', 'mirror battle');
    const room = env.gs.rooms.get(host.code)!;
    expect(room.players[0]?.deck).toHaveLength(8);
    expect(room.players[0]?.deck).toEqual(room.players[1]?.deck);
    expect(host.state!.battle!.hand[0]).toEqual(host.state!.battle!.hand[1]);
  });

  it('auto-picks on timeout and completes a Double Elixir Triple Draft', async () => {
    const env = await boot({ pickTimeoutMs: 35 });
    const { host, guest } = await startMatch(env, 'double');
    await waitFor(() => host.state?.phase === 'draft', 'double draft phase');
    // Nobody sends a pick. Each round resolves automatically after its deadline.
    await waitFor(() => host.state?.phase === 'battle' && guest.state?.phase === 'battle', 'auto-picked battle', 5000);
    const room = env.gs.rooms.get(host.code)!;
    for (const team of [0, 1] as Team[]) {
      const deck = room.players[team]!.deck;
      expect(deck).toHaveLength(8);
      expect(new Set(deck).size).toBe(8);
      expect(deck.every((id) => !CARD_MAP[id].hidden)).toBe(true);
    }
    await waitFor(() => (host.state?.battle?.elixirRate ?? 0) > 0.7, 'double elixir rate');
    expect(host.state!.battle!.elixirRate).toBeCloseTo(2 / 2.8, 2);
    expect(host.state!.battle!.suddenDeath).toBe(false);
  });
});

describe('real-time battle synchronization', () => {
  it('synchronizes deployment, hand cycling, damage, elixir, and tower health on both clients', async () => {
    const env = await boot();
    const { host, guest } = await startClassicBattle(env, DECK_FIRE, DECK_B);

    // Host casts Fireball at the red left Princess Tower.
    const cast = await host.send<{ cardId: string }>('room:play', { handIndex: 0, x: 3.5, y: 7.8 });
    expect(cast.ok, JSON.stringify(cast.error)).toBe(true);
    expect(cast.data?.cardId).toBe('fireball');
    await waitFor(
      () =>
        host.state?.battle?.towers.find((t) => t.id === 't1-left')?.hp === 2776 &&
        guest.state?.battle?.towers.find((t) => t.id === 't1-left')?.hp === 2776,
      'Fireball damage on both clients',
      3500,
    );

    // Damage, tower health, crowns, hands, and elixir match across both clients.
    const sync = () => {
      const hb = host.state!.battle!;
      const gb = guest.state!.battle!;
      expect(hb.towers.map((t) => ({ id: t.id, hp: t.hp, active: t.active }))).toEqual(gb.towers.map((t) => ({ id: t.id, hp: t.hp, active: t.active })));
      expect(hb.crowns).toEqual(gb.crowns);
      expect(hb.hand).toEqual(gb.hand);
      expect(hb.nextCard).toEqual(gb.nextCard);
      expect(hb.elixir[0]).toBeCloseTo(gb.elixir[0], 1);
      expect(hb.elixir[1]).toBeCloseTo(gb.elixir[1], 1);
      expect(Math.abs(hb.timeLeft - gb.timeLeft)).toBeLessThanOrEqual(0.11);
    };
    sync();
    expect(host.state!.battle!.towers.find((t) => t.id === 't1-left')!.hp).toBe(2776);
    expect(host.state!.battle!.towers.find((t) => t.id === 't0-left')!.hp).toBe(3052);
    expect(host.state!.battle!.hand[0][0]).toBe('skeletons');
    expect(guest.state!.battle!.hand[0][0]).toBe('skeletons');
    expect(host.state!.battle!.elixir[0]).toBeLessThan(3);

    // Host deploys the next hand card (Skeletons). Both arenas receive the same unit.
    await waitFor(() => (host.state?.battle?.elixir[0] ?? 0) >= 1.05, 'host elixir for Skeletons', 2500);
    const deploy = await host.send<{ cardId: string }>('room:play', { handIndex: 0, x: 9, y: 21 });
    expect(deploy.ok, JSON.stringify(deploy.error)).toBe(true);
    expect(deploy.data?.cardId).toBe('skeletons');
    await waitFor(
      () =>
        (host.state?.battle?.units.filter((u) => u.team === 0 && u.cardId === 'skeletons').length ?? 0) >= 1 &&
        (guest.state?.battle?.units.filter((u) => u.team === 0 && u.cardId === 'skeletons').length ?? 0) >= 1,
      'Skeletons unit on both clients',
      2500,
    );
    const hUnits = host.state!.battle!.units.filter((u) => u.team === 0 && u.cardId === 'skeletons').map((u) => u.id).sort();
    const gUnits = guest.state!.battle!.units.filter((u) => u.team === 0 && u.cardId === 'skeletons').map((u) => u.id).sort();
    expect(hUnits).toHaveLength(3);
    expect(gUnits).toEqual(hUnits);
    expect(host.state!.battle!.hand[0]).toEqual(guest.state!.battle!.hand[0]);
    sync();

    // Guest responds with a Musketeer. Both clients see the red unit and the same hand/elixir.
    const guestPlay = await guest.send<{ cardId: string }>('room:play', { handIndex: 0, x: 9, y: 11.5 });
    expect(guestPlay.ok, JSON.stringify(guestPlay.error)).toBe(true);
    expect(guestPlay.data?.cardId).toBe('musketeer');
    await waitFor(
      () =>
        host.state?.battle?.units.some((u) => u.team === 1 && u.cardId === 'musketeer') === true &&
        guest.state?.battle?.units.some((u) => u.team === 1 && u.cardId === 'musketeer') === true,
      'Musketeer unit on both clients',
      2500,
    );
    expect(host.state!.battle!.units.map((u) => `${u.team}:${u.cardId}`).sort()).toEqual(
      guest.state!.battle!.units.map((u) => `${u.team}:${u.cardId}`).sort(),
    );
    expect(host.state!.battle!.hand[1]).toEqual(guest.state!.battle!.hand[1]);
    expect(host.state!.battle!.elixir[1]).toBeLessThan(4);
    sync();

    // Timer and elixir advance on both clients in real time.
    const t1 = host.state!.battle!.timeLeft;
    const e1 = host.state!.battle!.elixir[0];
    await sleep(320);
    const hb = host.state!.battle!;
    const gb = guest.state!.battle!;
    expect(hb.timeLeft).toBeLessThan(t1 - 0.2);
    expect(gb.timeLeft).toBeLessThan(t1 - 0.2);
    expect(hb.elixir[0]).toBeGreaterThan(e1 + 0.05);
    expect(Math.abs(hb.elixir[0] - gb.elixir[0])).toBeLessThan(0.06);
    expect(Math.abs(hb.timeLeft - gb.timeLeft)).toBeLessThan(0.11);

    // Invalid plays are rejected server-side and never change the shared state.
    expect((await host.send('room:play', { handIndex: 0, x: 9, y: 10 })).error?.code).toBe('NOT_ENOUGH_ELIXIR');
    expect((await guest.send('room:play', { handIndex: 9, x: 9, y: 11 })).error?.code).toBe('BAD_HAND');
    expect((await guest.send('room:play', {} as never)).error?.code).toBe('BAD_HAND');
    expect(env.gs.rooms.get(host.code)?.engine?.snapshot().units.every((u) => u.team === 0 || u.cardId === 'musketeer')).toBe(true);
  });
});

describe('disconnects, reconnection, forfeits, and rematches', () => {
  it('pauses on disconnect, preserves the match, restores state on resume, and forbids a second controller', async () => {
    const env = await boot({ disconnectGraceMs: 700 });
    const { host, guest } = await startClassicBattle(env, DECK_HOG, DECK_B);
    const room = env.gs.rooms.get(host.code)!;
    expect(room.players[1]?.connected).toBe(true);

    // Host deploys a Hog Rider before the disconnect so there is state to restore.
    expect((await host.send('room:play', { handIndex: 0, x: 3.5, y: 20 })).ok).toBe(true);
    await waitFor(
      () => host.state?.battle?.units.some((u) => u.cardId === 'hog_rider') === true && guest.state?.battle?.units.some((u) => u.cardId === 'hog_rider') === true,
      'hog deployed before disconnect',
    );
    const savedGuest = { code: guest.code, playerId: guest.playerId, token: guest.token };
    const hogHpBefore = host.state!.battle!.units.find((u) => u.cardId === 'hog_rider')!.hp;

    // Drop the guest's WebSocket without leaving. The server holds the seat and pauses the sim.
    guest.socket.disconnect();
    await waitFor(() => host.state?.players[1]?.connected === false, 'host notified of disconnect');
    const pausedTime = room.engine!.time;
    await sleep(300);
    expect(room.engine!.time - pausedTime).toBeLessThan(0.08);
    expect(room.phase).toBe('battle');
    expect(room.players[1]?.id).toBe(savedGuest.playerId);

    // A wrong token cannot take the seat.
    const thief = await TestClient.connect(env);
    expect((await thief.resume({ ...savedGuest, token: 'wrong' })).error?.code).toBe('INVALID_SESSION');
    expect((await thief.send('room:play', { handIndex: 0, x: 9, y: 21 })).error?.code).toBe('NOT_IN_ROOM');

    // Resume with the real token on a brand-new socket.
    const guest2 = await TestClient.connect(env);
    const resumed = await guest2.resume(savedGuest);
    expect(resumed.ok, JSON.stringify(resumed.error)).toBe(true);
    expect(resumed.data?.team).toBe(1);
    expect(resumed.data?.state.phase).toBe('battle');
    await waitFor(() => host.state?.players[1]?.connected === true && guest2.state?.phase === 'battle', 'host sees reconnection');
    expect(guest2.state!.battle!.units.some((u) => u.cardId === 'hog_rider')).toBe(true);
    expect(guest2.state!.battle!.hand[1]).toEqual(room.players[1]!.deck.slice(0, 4));
    expect(guest2.state!.battle!.units.find((u) => u.cardId === 'hog_rider')!.hp).toBe(hogHpBefore);
    expect(room.players[1]?.socketId).toBe(guest2.socket.id);

    // The simulation resumes after both seats are connected again.
    await sleep(260);
    expect(room.engine!.time).toBeGreaterThan(pausedTime + 0.15);

    // A valid resume token replaces the old socket; the old socket can no longer control the seat.
    const host2 = await TestClient.connect(env);
    const takeover = await host2.resume({ code: host.code, playerId: host.playerId, token: host.token });
    expect(takeover.ok, JSON.stringify(takeover.error)).toBe(true);
    await waitFor(() => host.closed?.code === host.code, 'old host socket unbound');
    const stalePlay = await host.send('room:play', { handIndex: 0, x: 9, y: 21 });
    expect(stalePlay.ok).toBe(false);
    expect(stalePlay.error?.code).toBe('NOT_IN_ROOM');
    expect((await host2.send('room:play', { handIndex: 0, x: 9, y: 21 })).ok).toBe(true);
  });

  it('forfeits after the reconnect grace expires, reveals the result, and supports rematch into a new battle', async () => {
    const env = await boot({ disconnectGraceMs: 140 });
    const { host, guest } = await startMatch(env, 'random');
    await waitFor(() => host.state?.phase === 'battle' && guest.state?.phase === 'battle', 'random battle');
    expect(host.state!.battle!.hand[0]).toHaveLength(4);
    expect(host.state!.battle!.hand[1]).toHaveLength(4);
    const room = env.gs.rooms.get(host.code)!;
    expect(room.players[0]?.deck).toHaveLength(8);
    expect(room.players[1]?.deck).toHaveLength(8);
    const savedGuest = { code: guest.code, playerId: guest.playerId, token: guest.token };

    // Guest drops and does not come back in time.
    guest.socket.disconnect();
    await waitFor(
      () => host.state?.phase === 'result' && host.state.result?.winner === 0,
      'forfeit result on host',
      3000,
    );
    expect(host.state!.result!.reason).toBe('Opponent disconnected');
    expect(host.state!.battle!.ended).toBe(true);
    // Both decks are revealed on the result screen.
    expect(host.state!.players[0]?.deck).toHaveLength(8);
    expect(host.state!.players[1]?.deck).toHaveLength(8);

    // The forfeiting player can reconnect and see the result, then vote to rematch.
    const guest2 = await TestClient.connect(env);
    const resumed = await guest2.resume(savedGuest);
    expect(resumed.ok, JSON.stringify(resumed.error)).toBe(true);
    expect(guest2.state?.phase).toBe('result');
    expect(guest2.state?.result?.winner).toBe(0);
    expect(guest2.state?.players[1]?.deck).toHaveLength(8);

    expect((await host.send('room:rematch')).ok).toBe(true);
    await waitFor(() => host.state?.rematchVotes?.[0] === true && guest2.state?.rematchVotes?.[0] === true, 'host rematch vote');
    expect(host.state?.phase).toBe('result');
    expect(guest2.state?.rematchVotes?.[1]).toBe(false);

    expect((await guest2.send('room:rematch')).ok).toBe(true);
    await waitFor(() => host.state?.phase === 'lobby' && guest2.state?.phase === 'lobby', 'rematch returns to lobby');
    for (const state of [host.state!, guest2.state!]) {
      expect(state.mode).toBe('random');
      expect(state.result).toBeUndefined();
      expect(state.battle).toBeUndefined();
      expect(state.draft).toBeUndefined();
      expect(state.players[0]?.ready).toBe(false);
      expect(state.players[1]?.ready).toBe(false);
      expect(state.players[0]?.deck).toBeUndefined();
    }

    // Immediately play another match in the same room.
    expect((await host.send('room:ready', { ready: true })).ok).toBe(true);
    expect((await guest2.send('room:ready', { ready: true })).ok).toBe(true);
    await waitFor(() => host.state?.phase === 'battle' && guest2.state?.phase === 'battle', 'second battle');
    expect(room.phase).toBe('battle');
    expect(room.engine!.time).toBeLessThan(1);
    expect(host.state!.battle!.hand[0]).toHaveLength(4);
    expect(guest2.state!.battle!.hand[1]).toHaveLength(4);
    expect(host.state!.battle!.crowns).toEqual([0, 0]);
    expect(room.players[0]?.deck).toHaveLength(8);
    expect(room.players[1]?.deck).toHaveLength(8);
  });

  it('removes a player who leaves during the draft and returns the other player to the lobby', async () => {
    const env = await boot();
    const { host, guest } = await startMatch(env, 'triple');
    await waitFor(() => host.state?.phase === 'draft' && guest.state?.phase === 'draft', 'triple draft');
    expect((await guest.send('room:leave')).ok).toBe(true);
    await waitFor(() => host.state?.phase === 'lobby' && host.state?.players[1] === null, 'lobby after draft leave');
    expect(host.state?.players[0]?.name).toBe('Alice');
    expect(host.state?.hostTeam).toBe(0);
    expect(host.state?.draft).toBeUndefined();

    // A new player can fill the free seat.
    const newcomer = await TestClient.connect(env);
    const joined = await newcomer.join(host.code, 'Carol');
    expect(joined.ok, JSON.stringify(joined.error)).toBe(true);
    expect(joined.data?.team).toBe(1);
    await waitFor(() => host.state?.players[1]?.name === 'Carol', 'newcomer fills seat');
  });
});
