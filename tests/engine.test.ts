import { describe, expect, it } from 'vitest';
import { ARENA, BattleEngine } from '../shared/engine';
import { CARDS, LIBRARY, MEGA_POOL_SIZE, MEGA_SEQUENCE, getCard } from '../shared/cards';
import type { GameModeId, Team } from '../shared/types';

const STEP = ARENA.TICK;

function deck(first: string, extras: string[] = []): string[] {
  const all = [first, ...extras, ...LIBRARY.map((c) => c.id)];
  return all.filter((id, i) => all.indexOf(id) === i).slice(0, 8);
}

function createEngine(
  first = 'knight',
  opts: { mode?: GameModeId; team1First?: string; team0Deck?: string[]; team1Deck?: string[] } = {},
): BattleEngine {
  return new BattleEngine({
    mode: opts.mode ?? 'triple',
    decks: [opts.team0Deck ?? deck(first), opts.team1Deck ?? deck(opts.team1First ?? 'knight')],
    seed: 42,
  });
}

function stepFor(engine: BattleEngine, seconds: number): void {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i++) engine.step(STEP);
}

function tower(engine: BattleEngine, id: string) {
  return engine.towers.find((t) => t.id === id)!;
}

/** Fires rockets from hand slot `handIndex` until the target tower is destroyed. */
function rocketTower(engine: BattleEngine, team: Team, towerId: 'left' | 'right' | 'king', handIndex = 0, maxShots = 15): number {
  const pos = {
    left: { x: 3.5, y: 7.8 },
    right: { x: 14.5, y: 7.8 },
    king: { x: 9, y: 3.6 },
  }[towerId];
  const target = tower(engine, `t${team === 0 ? 1 : 0}-${towerId}`);
  let shots = 0;
  while (target.hp > 0 && shots < maxShots) {
    engine.elixir[team] = 10;
    const result = engine.playCard(team, handIndex, pos.x, pos.y);
    expect(result.ok, `rocket ${shots + 1} rejected: ${result.error?.code} ${result.error?.message}`).toBe(true);
    shots++;
    stepFor(engine, 1.3);
  }
  return shots;
}

describe('card library', () => {
  it('contains a broad, unique, fully unlocked library and excludes tokens', () => {
    expect(LIBRARY.length).toBeGreaterThanOrEqual(60);
    expect(new Set(CARDS.map((c) => c.id)).size).toBe(CARDS.length);
    expect(LIBRARY.every((c) => !c.hidden)).toBe(true);
    expect(LIBRARY.every((c) => c.cost > 0)).toBe(true);
    for (const id of ['knight', 'hog_rider', 'fireball', 'inferno_tower', 'graveyard', 'mega_knight', 'electro_wizard']) {
      expect(LIBRARY.some((c) => c.id === id)).toBe(true);
    }
    // Tokens exist for spawners but cannot be picked.
    for (const id of ['skeleton', 'goblin', 'spear_goblin', 'barbarian', 'brawler', 'lava_pup']) {
      expect(getCard(id).hidden).toBe(true);
      expect(LIBRARY.some((c) => c.id === id)).toBe(false);
    }
    // Every card referenced by a spawner, death spawn, spell field, or formation must exist as a token.
    for (const c of CARDS) {
      const refs = [c.spawn?.card, c.deathSpawn?.card, c.spell?.graveyard?.card, ...(c.composition ?? []).map((p) => p.card)].filter(
        (id): id is string => Boolean(id),
      );
      for (const ref of refs) expect(() => getCard(ref), `${c.id} references missing card ${ref}`).not.toThrow();
    }
    // Mega Draft uses a 36-card pool and a 16-pick snake order with 8 picks each.
    expect(MEGA_POOL_SIZE).toBe(36);
    expect(MEGA_SEQUENCE).toHaveLength(16);
    expect(MEGA_SEQUENCE.filter((t) => t === 0)).toHaveLength(8);
    expect(MEGA_SEQUENCE.filter((t) => t === 1)).toHaveLength(8);
    expect(MEGA_SEQUENCE[0]).toBe(0);
    expect(MEGA_SEQUENCE[15]).toBe(1);
  });
});

describe('elixir', () => {
  it('starts at 5, generates at the classic rate, and caps at 10', () => {
    const engine = createEngine();
    expect(engine.snapshot().elixir).toEqual([5, 5]);
    stepFor(engine, 2.8);
    expect(engine.snapshot().elixir[0]).toBeCloseTo(6, 2);
    expect(engine.snapshot().elixir[1]).toBeCloseTo(6, 2);
    stepFor(engine, 30);
    expect(engine.snapshot().elixir).toEqual([10, 10]);
  });

  it('double elixir mode generates twice as fast', () => {
    const engine = createEngine('knight', { mode: 'double' });
    stepFor(engine, 2.8);
    expect(engine.snapshot().elixir[0]).toBeCloseTo(7, 2);
    expect(engine.snapshot().elixirRate).toBeGreaterThan(0.7);
  });
});

describe('card deployment', () => {
  it('spends elixir, cycles the hand, and deploys a troop', () => {
    const engine = createEngine('knight');
    const before = engine.snapshot();
    const result = engine.playCard(0, 0, 9, 21);
    expect(result.ok).toBe(true);
    const after = engine.snapshot();
    expect(after.elixir[0]).toBeCloseTo(2, 5);
    expect(before.hand[0][0]).toBe('knight');
    expect(after.hand[0][0]).toBe(before.nextCard[0]);
    expect(after.hand[0].slice(1)).toEqual(before.hand[0].slice(1));
    expect(after.nextCard[0]).not.toBe(before.nextCard[0]);
    const knight = after.units.find((u) => u.cardId === 'knight' && u.team === 0);
    expect(knight).toBeTruthy();
    expect(knight?.state).toBe('deploying');
    expect(knight?.hp).toBe(1760);
  });

  it('rejects unaffordable cards, enemy-half deployment, the river, and tower footprints', () => {
    const engine = createEngine('mega_knight'); // cost 7, only 5 elixir
    const poor = engine.playCard(0, 0, 9, 21);
    expect(poor.ok).toBe(false);
    expect(poor.error?.code).toBe('NOT_ENOUGH_ELIXIR');

    const engine2 = createEngine('knight');
    expect(engine2.playCard(0, 0, 9, 10).error?.code).toBe('OWN_SIDE_ONLY');
    expect(engine2.playCard(0, 0, 9, 16).error?.code).toBe('RIVER');
    expect(engine2.playCard(0, 0, 9, 28.4).error?.code).toBe('TOWER');
    expect(engine2.playCard(0, 0, 3.5, 24.2).error?.code).toBe('TOWER');
    expect(engine2.elixir[0]).toBe(5);

    // The Log is a spell, but it must be cast on your own side.
    const logEngine = createEngine('the_log');
    expect(logEngine.playCard(0, 0, 9, 10).error?.code).toBe('OWN_SIDE_ONLY');
    expect(logEngine.playCard(0, 0, 9, 21).ok).toBe(true);
    // Regular spells can be cast anywhere (except open river water).
    const fireEngine = createEngine('fireball');
    expect(fireEngine.playCard(0, 0, 3.5, 7.8).ok).toBe(true);
    expect(createEngine('zap').playCard(0, 0, 9, 16).error?.code).toBe('RIVER');
  });

  it('opens forward deployment in a lane after the enemy Princess Tower falls', () => {
    const team0Deck = ['hog_rider', 'rocket', 'rocket', 'rocket', 'rocket', 'rocket', 'rocket', 'rocket'];
    const engine = createEngine('hog_rider', { team0Deck });
    // Forward deployment is blocked while both enemy towers stand.
    engine.elixir[0] = 10;
    expect(engine.playCard(0, 0, 4.5, 13.5).error?.code).toBe('OWN_SIDE_ONLY');

    const shots = rocketTower(engine, 0, 'left', 1);
    expect(shots).toBe(7);
    expect(tower(engine, 't1-left').hp).toBe(0);
    expect(tower(engine, 't1-king').active).toBe(true);
    expect(engine.ended).toBe(false);
    expect(engine.crowns[0]).toBe(1);

    // The destroyed lane now allows forward deployment; the other lane stays closed.
    engine.elixir[0] = 10;
    const blocked = engine.playCard(0, 0, 12.5, 13.5);
    expect(blocked.error?.code).toBe('OWN_SIDE_ONLY');
    engine.elixir[0] = 10;
    expect(engine.playCard(0, 0, 4.5, 13.5).ok).toBe(true);
  });
});

describe('targeting and movement', () => {
  it('routes ground troops over a bridge instead of walking through the river', () => {
    const engine = createEngine('knight');
    expect(engine.playCard(0, 0, 9, 21.5).ok).toBe(true);
    stepFor(engine, 9.0);
    const knight = engine.snapshot().units.find((u) => u.team === 0 && u.cardId === 'knight')!;
    expect(knight).toBeTruthy();
    expect(knight.x).toBeGreaterThan(2.6);
    expect(knight.x).toBeLessThan(4.4);
    expect(knight.y).toBeGreaterThan(ARENA.RIVER_TOP);
    expect(knight.y).toBeLessThan(ARENA.RIVER_BOTTOM + 0.5);
  });

  it('lets building-targeting troops ignore defenders and walk toward towers', () => {
    const engine = createEngine('giant', { team1First: 'knight' });
    expect(engine.playCard(0, 0, 9, 21.5).ok).toBe(true);
    stepFor(engine, 0.8);
    expect(engine.playCard(1, 0, 9, 12.5).ok).toBe(true);
    stepFor(engine, 2.0);
    const snap = engine.snapshot();
    const giant = snap.units.find((u) => u.team === 0 && u.cardId === 'giant')!;
    const defender = snap.units.find((u) => u.team === 1 && u.cardId === 'knight');
    expect(giant).toBeTruthy();
    expect(defender).toBeTruthy();
    expect(giant.targetId?.startsWith('t')).toBe(true);
  });

  it('ground-only troops ignore air troops, while ranged anti-air troops damage them', () => {
    const groundEngine = createEngine('knight', { team1First: 'minions' });
    stepFor(groundEngine, 0.1);
    expect(groundEngine.playCard(0, 0, 4, 21.5).ok).toBe(true);
    expect(groundEngine.playCard(1, 0, 4, 12.0).ok).toBe(true);
    stepFor(groundEngine, 2.6);
    const groundSnap = groundEngine.snapshot();
    const knight = groundSnap.units.find((u) => u.team === 0 && u.cardId === 'knight')!;
    expect(groundSnap.units.some((u) => u.team === 1 && u.cardId === 'minions')).toBe(true);
    expect(knight.targetId?.startsWith('t')).toBe(true);

    const airEngine = createEngine('archers', { team1First: 'minions' });
    stepFor(airEngine, 0.1);
    expect(airEngine.playCard(0, 0, 4, 21.5).ok).toBe(true);
    expect(airEngine.playCard(1, 0, 4, 11.5).ok).toBe(true);
    let minionsDamaged = false;
    for (let i = 0; i < 200; i++) {
      airEngine.step(STEP);
      const snap = airEngine.snapshot();
      const minions = snap.units.filter((u) => u.team === 1 && u.cardId === 'minions');
      if (minions.some((m) => m.hp < m.maxHp) || minions.length < 3) {
        minionsDamaged = true;
        break;
      }
    }
    expect(minionsDamaged).toBe(true);
  });

  it('Princess Towers fire at enemies that come into range', () => {
    const engine = createEngine('knight');
    expect(engine.snapshot().towers).toHaveLength(6);
    expect(engine.playCard(0, 0, 3.5, 19.2).ok).toBe(true);
    let damaged = false;
    for (let i = 0; i < 140; i++) {
      engine.step(STEP);
      const knight = engine.snapshot().units.find((u) => u.team === 0 && u.cardId === 'knight');
      if (knight && knight.hp < knight.maxHp) {
        damaged = true;
        break;
      }
    }
    expect(damaged).toBe(true);
    expect(engine.snapshot().towers.find((t) => t.id === 't0-left')!.hp).toBe(3052);
  });
});

describe('spells', () => {
  it('Fireball applies area damage and reduced tower damage', () => {
    const engine = createEngine('fireball');
    const result = engine.playCard(0, 0, 3.5, 7.8);
    expect(result.ok).toBe(true);
    expect(engine.elixir[0]).toBeCloseTo(1, 5);
    stepFor(engine, 1.0);
    const snap = engine.snapshot();
    const redLeft = snap.towers.find((t) => t.id === 't1-left')!;
    const redRight = snap.towers.find((t) => t.id === 't1-right')!;
    expect(redLeft.hp).toBe(Math.round(3052 - 689 * 0.4));
    expect(redRight.hp).toBe(3052);
    expect(snap.elixir[0]).toBeCloseTo(1 + 1.0 / 2.8, 1);
  });

  it('Arrows clear a Skeleton Army swarm', () => {
    const engine = createEngine('arrows', { team1First: 'skeleton_army' });
    expect(engine.playCard(1, 0, 9, 12.5).ok).toBe(true);
    stepFor(engine, 0.2);
    expect(engine.snapshot().units.filter((u) => u.team === 1 && u.cardId === 'skeleton_army')).toHaveLength(15);
    expect(engine.playCard(0, 0, 9, 12.5).ok).toBe(true);
    stepFor(engine, 0.9);
    const snap = engine.snapshot();
    expect(snap.units.filter((u) => u.team === 1 && u.cardId === 'skeleton_army')).toHaveLength(0);
    expect(engine.elixir[1]).toBeCloseTo(2 + 1.1 / 2.8, 1);
  });

  it('Zap damages, stuns, and then releases a Knight', () => {
    const engine = createEngine('zap', { team1First: 'knight' });
    expect(engine.playCard(1, 0, 9, 12.5).ok).toBe(true);
    stepFor(engine, 1.25);
    const before = engine.snapshot().units.find((u) => u.team === 1 && u.cardId === 'knight')!;
    expect(before.hp).toBe(1760);
    expect(engine.playCard(0, 0, 9, 12.5).ok).toBe(true);
    stepFor(engine, 0.25);
    const stunned = engine.snapshot().units.find((u) => u.team === 1 && u.cardId === 'knight')!;
    expect(stunned.hp).toBe(1760 - 192);
    expect(stunned.stunned).toBe(true);
    stepFor(engine, 0.8);
    const released = engine.snapshot().units.find((u) => u.team === 1 && u.cardId === 'knight')!;
    expect(released.stunned).toBeFalsy();
  });

  it('The Log rolls through a bridge and crushes ground troops', () => {
    const engine = createEngine('the_log', { team1First: 'goblins' });
    expect(engine.playCard(1, 0, 3.5, 12.2).ok).toBe(true);
    stepFor(engine, 1.3);
    expect(engine.snapshot().units.filter((u) => u.team === 1 && u.cardId === 'goblins')).toHaveLength(3);
    expect(engine.playCard(0, 0, 3.5, 19.5).ok).toBe(true);
    stepFor(engine, 1.5);
    expect(engine.snapshot().units.filter((u) => u.team === 1 && u.cardId === 'goblins')).toHaveLength(0);
  });

  it('Graveyard spawns friendly Skeletons inside the target area', () => {
    const engine = createEngine('graveyard');
    expect(engine.playCard(0, 0, 9, 11.0).ok).toBe(true);
    stepFor(engine, 1.6);
    const skeletons = engine.snapshot().units.filter((u) => u.team === 0 && u.cardId === 'skeleton');
    expect(skeletons.length).toBeGreaterThanOrEqual(1);
  });

  it('Poison leaves a lingering damage zone that hurts troops and towers', () => {
    const engine = createEngine('poison', { team1First: 'knight' });
    expect(engine.playCard(1, 0, 3.5, 12.0).ok).toBe(true);
    stepFor(engine, 1.25);
    const beforeTower = tower(engine, 't1-left').hp;
    expect(engine.playCard(0, 0, 3.5, 11.0).ok).toBe(true);
    stepFor(engine, 2.0);
    const snap = engine.snapshot();
    const zone = snap.projectiles.find((p) => p.kind === 'zone' && p.cardId === 'poison');
    expect(zone).toBeTruthy();
    expect(tower(engine, 't1-left').hp).toBeLessThan(beforeTower);
  });
});

describe('buildings and spawners', () => {
  it('deploys buildings, spawns tokens, and removes buildings when their lifetime ends', () => {
    const engine = createEngine('tombstone');
    expect(engine.playCard(0, 0, 9, 21.5).ok).toBe(true);
    const placed = engine.snapshot().units.find((u) => u.cardId === 'tombstone');
    expect(placed?.kind).toBe('building');
    expect(placed?.hp).toBe(600);
    stepFor(engine, 3.0);
    const mid = engine.snapshot();
    expect(mid.units.some((u) => u.cardId === 'tombstone' && u.kind === 'building')).toBe(true);
    expect(mid.units.filter((u) => u.team === 0 && u.cardId === 'skeleton').length).toBeGreaterThanOrEqual(1);
    stepFor(engine, 24.0);
    expect(engine.snapshot().units.some((u) => u.cardId === 'tombstone' && u.kind === 'building')).toBe(false);
    expect(engine.ended).toBe(false);
  });

  it('Goblin Hut and Goblin Gang spawn their hidden goblin tokens without errors', () => {
    const hut = createEngine('goblin_hut');
    expect(hut.playCard(0, 0, 9, 21.5).ok).toBe(true);
    stepFor(hut, 2.6);
    expect(hut.snapshot().units.filter((u) => u.team === 0 && u.cardId === 'spear_goblin').length).toBeGreaterThanOrEqual(1);

    const gang = createEngine('goblin_gang');
    expect(gang.playCard(0, 0, 9, 21.5).ok).toBe(true);
    stepFor(gang, 1.4);
    const units = gang.snapshot().units.filter((u) => u.team === 0);
    expect(units.filter((u) => u.cardId === 'goblin')).toHaveLength(3);
    expect(units.filter((u) => u.cardId === 'spear_goblin')).toHaveLength(3);
  });

  it('a defending Cannon shoots an approaching Hog Rider', () => {
    const engine = createEngine('cannon', { team1First: 'hog_rider' });
    expect(engine.playCard(0, 0, 3.5, 20.5).ok).toBe(true);
    stepFor(engine, 0.7);
    expect(engine.playCard(1, 0, 3.5, 13.0).ok).toBe(true);
    stepFor(engine, 4.0);
    const hog = engine.snapshot().units.find((u) => u.team === 1 && u.cardId === 'hog_rider');
    expect(hog).toBeTruthy();
    expect(hog!.hp).toBeLessThan(1808);
    expect(engine.snapshot().units.some((u) => u.team === 0 && u.cardId === 'cannon')).toBe(true);
  });
});

describe('towers, overtime, and victory', () => {
  it('a destroyed Princess Tower grants one crown, activates the King Tower, and does not end standard time', () => {
    const engine = createEngine('rocket', { team0Deck: Array(8).fill('rocket') });
    const shots = rocketTower(engine, 0, 'left');
    expect(shots).toBe(7);
    const snap = engine.snapshot();
    expect(snap.towers.find((t) => t.id === 't1-left')!.hp).toBe(0);
    expect(snap.towers.find((t) => t.id === 't1-king')!.active).toBe(true);
    expect(snap.crowns[0]).toBe(1);
    expect(snap.ended).toBe(false);
    expect(snap.fx.some((f) => f.kind === 'towerDown')).toBe(true);
  });

  it('damaging the King Tower wakes it up and destroying it wins with three crowns', () => {
    const engine = createEngine('rocket', { team0Deck: Array(8).fill('rocket') });
    engine.elixir[0] = 10;
    expect(engine.playCard(0, 0, 9, 3.6).ok).toBe(true);
    stepFor(engine, 1.3);
    let snap = engine.snapshot();
    expect(snap.towers.find((t) => t.id === 't1-king')!.active).toBe(true);
    expect(snap.towers.find((t) => t.id === 't1-king')!.hp).toBeLessThan(4824);
    expect(snap.fx.some((f) => f.kind === 'kingActivate')).toBe(true);
    expect(engine.ended).toBe(false);

    // Eleven total Rockets are enough to destroy the King Tower.
    const fresh = createEngine('rocket', { team0Deck: Array(8).fill('rocket') });
    const shots = rocketTower(fresh, 0, 'king');
    expect(shots).toBe(11);
    snap = fresh.snapshot();
    expect(fresh.ended).toBe(true);
    expect(fresh.winner).toBe(0);
    expect(snap.crowns[0]).toBe(3);
    expect(fresh.reason).toContain('King Tower');
    expect(fresh.playCard(1, 0, 9, 21).error?.code).toBe('MATCH_ENDED');
  });

  it('Sudden Death ends the instant the first tower falls', () => {
    const engine = createEngine('rocket', { mode: 'sudden', team0Deck: Array(8).fill('rocket') });
    const shots = rocketTower(engine, 0, 'left');
    expect(shots).toBe(7);
    expect(engine.ended).toBe(true);
    expect(engine.winner).toBe(0);
    expect(engine.reason).toBe('First tower destroyed');
    expect(engine.crowns[0]).toBe(1);
  });

  it('full time with equal crowns starts Overtime with double elixir, then resolves a draw or tiebreak', () => {
    const engine = createEngine('zap', { mode: 'triple' });
    stepFor(engine, 181);
    let snap = engine.snapshot();
    expect(snap.overtime).toBe(true);
    expect(snap.ended).toBe(false);
    expect(snap.timeLeft).toBeGreaterThan(115);
    expect(snap.timeLeft).toBeLessThanOrEqual(120);
    expect(snap.elixirRate).toBeGreaterThan(0.7);
    expect(snap.elixir).toEqual([10, 10]);

    stepFor(engine, 125);
    snap = engine.snapshot();
    expect(engine.ended).toBe(true);
    expect(engine.winner).toBe('draw');
    expect(engine.reason).toContain('tower health tied');
  });

  it('overtime tiebreak favors the team with the healthier lowest tower', () => {
    const engine = createEngine('fireball', { mode: 'triple' });
    // Chip the enemy left tower without destroying it.
    expect(engine.playCard(0, 0, 3.5, 7.8).ok).toBe(true);
    stepFor(engine, 1.0);
    stepFor(engine, 300);
    expect(engine.ended).toBe(true);
    expect(engine.winner).toBe(0);
    expect(engine.reason).toContain('healthier lowest tower');
  });

  it('clears one-shot effects only when a snapshot is consumed', () => {
    const engine = createEngine('knight');
    expect(engine.playCard(0, 0, 9, 21).ok).toBe(true);
    expect(engine.snapshot().fx.length).toBeGreaterThan(0);
    const consumed = engine.consumeSnapshot();
    expect(consumed.fx.length).toBeGreaterThan(0);
    expect(engine.snapshot().fx).toHaveLength(0);
  });
});
