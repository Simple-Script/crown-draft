import { CARD_MAP, getCard } from './cards';
import type {
  Ack,
  BattleSnapshot,
  CardDef,
  FxEvent,
  FxKind,
  GameModeId,
  ProjectileKind,
  ProjectileView,
  TargetClass,
  Team,
  TowerView,
  UnitView,
} from './types';

export const ARENA = {
  W: 18,
  H: 32,
  RIVER_TOP: 14.8,
  RIVER_BOTTOM: 17.2,
  RIVER_CENTER: 16,
  BRIDGES: [3.5, 14.5] as readonly number[],
  BRIDGE_HALF: 1.0,
  BLUE_DEPLOY_Y: 18.6,
  RED_DEPLOY_Y: 13.4,
  FORWARD_Y: 12.8,
  TICK: 0.05,
} as const;

export interface TowerSeed {
  id: string;
  team: Team;
  slot: 'left' | 'right' | 'king';
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  radius: number;
  range: number;
  damage: number;
  hitSpeed: number;
}

export const TOWER_STATS = {
  princess: { hp: 3052, range: 7.5, damage: 109, hitSpeed: 0.8, radius: 1.1 },
  king: { hp: 4824, range: 7.0, damage: 120, hitSpeed: 1.0, radius: 1.45 },
};

export function makeTowerSeeds(): TowerSeed[] {
  const seeds: TowerSeed[] = [];
  for (const team of [0, 1] as Team[]) {
    const leftY = team === 0 ? 24.2 : 7.8;
    const kingY = team === 0 ? 28.4 : 3.6;
    seeds.push(
      { id: `t${team}-left`, team, slot: 'left', x: 3.5, y: leftY, ...TOWER_STATS.princess, hp: TOWER_STATS.princess.hp, maxHp: TOWER_STATS.princess.hp },
      { id: `t${team}-right`, team, slot: 'right', x: 14.5, y: leftY, ...TOWER_STATS.princess, hp: TOWER_STATS.princess.hp, maxHp: TOWER_STATS.princess.hp },
      { id: `t${team}-king`, team, slot: 'king', x: 9, y: kingY, ...TOWER_STATS.king, hp: TOWER_STATS.king.hp, maxHp: TOWER_STATS.king.hp },
    );
  }
  return seeds;
}

interface Tower extends TowerSeed {
  active: boolean;
  cooldown: number;
  targetId?: string;
  retargetTimer: number;
  flashTimer: number;
}

interface Unit {
  id: string;
  team: Team;
  cardId: string;
  card: CardDef;
  kind: 'troop' | 'building';
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  radius: number;
  flying: boolean;
  state: 'deploying' | 'moving' | 'attacking';
  deployTimer: number;
  deployTotal: number;
  cooldown: number;
  attackAnim: number;
  targetId?: string;
  retargetTimer: number;
  age: number;
  lifetime: number;
  spawnTimer: number;
  parentId?: string;
  spawnTag?: 'spawn' | 'death';
  chargeTime: number;
  charged: boolean;
  infernoTime: number;
  infernoTargetId?: string;
  stunTimer: number;
  slowTimer: number;
  slowFactor: number;
  flashTimer: number;
  dead: boolean;
  exploded: boolean;
  baseX: number;
  baseY: number;
}

interface Projectile {
  id: number;
  kind: ProjectileKind;
  team: Team;
  cardId: string;
  x: number;
  y: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  targetId?: string;
  targetType?: 'unit' | 'tower';
  speed: number;
  progress: number;
  radius: number;
  duration: number;
  remaining: number;
  damage: number;
  splash: number;
  push: number;
  slowFactor?: number;
  slowTime: number;
  stunTime: number;
  logTraveled?: number;
  logDistance?: number;
  logDirX?: number;
  logDirY?: number;
  logHit?: Set<string>;
  dead: boolean;
}

interface Zone {
  id: string;
  team: Team;
  cardId: string;
  x: number;
  y: number;
  radius: number;
  remaining: number;
  duration: number;
  dps: number;
  towerFactor: number;
  slowFactor?: number;
  slowTime: number;
  groundOnly: boolean;
  tickTimer: number;
  kind: 'zone';
}

interface SpawnField {
  id: string;
  team: Team;
  cardId: string;
  x: number;
  y: number;
  radius: number;
  remaining: number;
  duration: number;
  timer: number;
  interval: number;
  spawnCard: string;
  kind: 'field';
}

function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export interface EngineOptions {
  mode: GameModeId;
  decks: [string[], string[]];
  seed?: number;
}

/**
 * Deterministic, server-authoritative Clash Royale style battle simulation.
 * No DOM or network access is used here, so the same engine runs on the server and in tests.
 */
export class BattleEngine {
  readonly mode: GameModeId;
  readonly seed: number;
  readonly towers: Tower[];
  readonly units: Unit[] = [];
  private projectiles: Projectile[] = [];
  private zones: Zone[] = [];
  private fields: SpawnField[] = [];
  private fx: FxEvent[] = [];
  private nextId = 1;
  private nextProjectileId = 1;
  private nextFxId = 1;
  private rngState: number;

  time = 0;
  timeLeft = 180;
  overtime = false;
  ended = false;
  winner: Team | 'draw' | null = null;
  reason?: string;
  crowns: [number, number] = [0, 0];
  elixir: [number, number] = [5, 5];
  private hands: [string[], string[]];
  private queues: [string[], string[]];
  private decks: [string[], string[]];
  private lastElixirRate = 1 / 2.8;
  readonly suddenDeath: boolean;

  constructor(options: EngineOptions) {
    this.mode = options.mode;
    this.seed = options.seed ?? 1;
    this.rngState = (this.seed >>> 0) || 1;
    this.suddenDeath = options.mode === 'sudden';
    const seeds = makeTowerSeeds();
    this.towers = seeds.map((s) => ({
      ...s,
      active: s.slot !== 'king',
      cooldown: 0,
      retargetTimer: 0,
      flashTimer: 0,
    }));
    for (const team of [0, 1] as Team[]) {
      if (!options.decks[team] || options.decks[team].length !== 8) {
        throw new Error(`Team ${team} needs an 8-card deck`);
      }
      for (const id of options.decks[team]) getCard(id);
    }
    this.decks = [options.decks[0].slice(), options.decks[1].slice()];
    this.hands = [this.decks[0].slice(0, 4), this.decks[1].slice(0, 4)];
    this.queues = [this.decks[0].slice(4), this.decks[1].slice(4)];
  }

  // ───────────── Public API ─────────────

  getHand(team: Team): string[] {
    return this.hands[team].slice();
  }

  getNextCard(team: Team): string {
    return this.queues[team][0];
  }

  getElixirRate(): number {
    return this.elixirRate();
  }

  /** Ends the battle from outside the simulation (disconnect forfeit or concession). */
  declareForfeit(winner: Team, reason: string): void {
    if (this.ended) return;
    this.ended = true;
    this.winner = winner;
    this.reason = reason;
    const loser: Team = winner === 0 ? 1 : 0;
    this.crowns[winner] = Math.max(this.crowns[winner], 1);
    this.crowns[loser] = Math.min(this.crowns[loser], 2);
  }

  clearFx(): void {
    this.fx = [];
  }

  /** Test helper: inspect a hidden unit without exposing it in snapshots. */
  getUnitDebug(id: string): { x: number; y: number; hp: number; team: Team; cardId: string; targetId?: string; state: string } | undefined {
    const u = this.units.find((x) => x.id === id);
    return u ? { x: u.x, y: u.y, hp: u.hp, team: u.team, cardId: u.cardId, targetId: u.targetId, state: u.state } : undefined;
  }

  /** Validates and plays a card from the team's current hand. */
  playCard(team: Team, handIndex: number, x: number, y: number): Ack<{ cardId: string }> {
    if (this.ended) return fail('MATCH_ENDED', 'This match has already ended.');
    if (team !== 0 && team !== 1) return fail('BAD_TEAM', 'Invalid team.');
    if (!Number.isInteger(handIndex) || handIndex < 0 || handIndex >= 4) {
      return fail('BAD_HAND', 'Choose a card from your hand.');
    }
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      return fail('BAD_POSITION', 'Invalid deployment position.');
    }
    const cardId = this.hands[team][handIndex];
    const card = CARD_MAP[cardId];
    if (!card) return fail('BAD_CARD', 'Unknown card.');
    if (Math.floor(this.elixir[team] + 1e-9) < card.cost) {
      return fail('NOT_ENOUGH_ELIXIR', 'Not enough elixir for that card.');
    }
    const placement = this.validatePlacement(card, team, x, y);
    if (!placement.ok) return fail(placement.code ?? 'BAD_PLACEMENT', placement.message ?? 'You cannot deploy there.');

    this.elixir[team] -= card.cost;
    const played = this.hands[team][handIndex];
    const incoming = this.queues[team].shift() as string;
    this.hands[team][handIndex] = incoming;
    this.queues[team].push(played);

    if (card.type === 'spell') {
      this.castSpell(team, card, x, y);
    } else {
      this.deployCard(team, card, x, y);
    }
    this.addFx('deploy', team, x, y, card.id);
    return { ok: true, data: { cardId } };
  }

  validatePlacement(
    card: CardDef,
    team: Team,
    x: number,
    y: number,
  ): { ok: boolean; code?: string; message?: string } {
    if (x < 0.5 || x > ARENA.W - 0.5 || y < 0.5 || y > ARENA.H - 0.5) {
      return { ok: false, code: 'OUT_OF_BOUNDS', message: 'Deploy inside the arena.' };
    }
    if (card.type === 'spell') {
      if (card.id === 'the_log' && !this.inOwnHalf(team, y)) {
        return { ok: false, code: 'OWN_SIDE_ONLY', message: 'The Log can only be placed on your side.' };
      }
      if (this.inRiver(y) && Math.abs(x - nearestBridge(x)) > ARENA.BRIDGE_HALF + 0.5) {
        return { ok: false, code: 'RIVER', message: 'Spells cannot target the river.' };
      }
      return { ok: true };
    }
    if (this.inRiver(y)) {
      return { ok: false, code: 'RIVER', message: 'Troops cannot be deployed in the river.' };
    }
    const freePlacement = card.deployAnywhere === true;
    if (!freePlacement && !this.canDeployInHalf(team, x, y)) {
      return { ok: false, code: 'OWN_SIDE_ONLY', message: 'Deploy on your side of the arena.' };
    }
    if (card.type === 'building' && card.deployAnywhere) {
      return { ok: false, code: 'BAD_PLACEMENT', message: 'Buildings cannot be deployed anywhere.' };
    }
    // Keep a small border margin and avoid tower footprints.
    if (x < 0.9 || x > ARENA.W - 0.9 || y < 0.9 || y > ARENA.H - 0.9) {
      return { ok: false, code: 'BORDER', message: 'Too close to the arena edge.' };
    }
    for (const tower of this.towers) {
      if (tower.hp > 0 && dist(x, y, tower.x, tower.y) < tower.radius + 0.55) {
        return { ok: false, code: 'TOWER', message: 'You cannot deploy on top of a tower.' };
      }
    }
    for (const unit of this.units) {
      if (unit.dead || unit.hp <= 0) continue;
      if (unit.kind === 'building' && dist(x, y, unit.x, unit.y) < unit.radius + 0.45) {
        return { ok: false, code: 'BLOCKED', message: 'That spot is blocked by a building.' };
      }
    }
    return { ok: true };
  }

  private canDeployInHalf(team: Team, x: number, y: number): boolean {
    if (this.inOwnHalf(team, y)) return true;
    // After an enemy princess tower falls, that lane opens for forward deployment.
    const enemy: Team = team === 0 ? 1 : 0;
    const left = this.towers.find((t) => t.team === enemy && t.slot === 'left');
    const right = this.towers.find((t) => t.team === enemy && t.slot === 'right');
    const laneOpen = x < 9 ? (left ? left.hp <= 0 : false) : (right ? right.hp <= 0 : false);
    return laneOpen && (team === 0 ? y >= ARENA.FORWARD_Y : y <= ARENA.H - ARENA.FORWARD_Y);
  }

  private inOwnHalf(team: Team, y: number): boolean {
    return team === 0 ? y >= ARENA.BLUE_DEPLOY_Y : y <= ARENA.RED_DEPLOY_Y;
  }

  private inRiver(y: number): boolean {
    return y > ARENA.RIVER_TOP && y < ARENA.RIVER_BOTTOM;
  }

  // ───────────── Main Simulation ─────────────

  step(dt: number): void {
    if (this.ended) return;
    dt = Math.min(Math.max(dt, 0), 0.1);
    this.time += dt;
    this.timeLeft -= dt;

    // Overtime starts only when full time ends with equal crowns.
    if (this.timeLeft <= 0) {
      this.handleTimeUp();
      if (this.ended) return;
    }

    // Elixir
    this.lastElixirRate = this.elixirRate();
    for (const team of [0, 1] as Team[]) {
      this.elixir[team] = Math.min(10, this.elixir[team] + this.lastElixirRate * dt);
    }

    // Timers
    for (const tower of this.towers) {
      if (tower.cooldown > 0) tower.cooldown = Math.max(0, tower.cooldown - dt);
      if (tower.flashTimer > 0) tower.flashTimer = Math.max(0, tower.flashTimer - dt);
    }

    // Units (snapshot so newly spawned units are processed next tick)
    for (const unit of [...this.units]) {
      if (unit.dead || unit.hp <= 0) continue;
      this.updateUnit(unit, dt);
    }

    // Projectiles
    for (const projectile of [...this.projectiles]) {
      if (projectile.dead) continue;
      this.updateProjectile(projectile, dt);
    }

    // Zones
    for (const zone of [...this.zones]) this.updateZone(zone, dt);

    // Graveyard style spawn fields
    for (const field of [...this.fields]) this.updateField(field, dt);

    // Towers fire after units moved so targeting uses fresh positions.
    for (const tower of this.towers) this.updateTower(tower, dt);

    // Separation and arena constraints
    this.resolveSeparation();

    // Cleanup
    this.projectiles = this.projectiles.filter((p) => !p.dead);
    this.units.splice(
      0,
      this.units.length,
      ...this.units.filter((u) => !u.dead && u.hp > 0),
    );
    this.zones = this.zones.filter((z) => z.remaining > 0);
    this.fields = this.fields.filter((f) => f.remaining > 0);

    if (!this.ended) this.checkEndConditions();
  }

  private elixirRate(): number {
    const double = this.mode === 'double' || this.overtime;
    return (double ? 2 : 1) / 2.8;
  }

  private handleTimeUp(): void {
    if (this.suddenDeath) {
      this.timeLeft = 0;
      this.finishByCrownsOrTiebreak('Time up');
      return;
    }
    if (!this.overtime) {
      if (this.crowns[0] !== this.crowns[1]) {
        this.timeLeft = 0;
        this.finish(this.crowns[0] > this.crowns[1] ? 0 : 1, 'Most crowns at full time');
        return;
      }
      this.overtime = true;
      this.timeLeft = 120;
      return;
    }
    this.timeLeft = 0;
    this.finishByCrownsOrTiebreak('Overtime ended');
  }

  private finishByCrownsOrTiebreak(label: string): void {
    if (this.crowns[0] !== this.crowns[1]) {
      this.finish(this.crowns[0] > this.crowns[1] ? 0 : 1, `${label} · most crowns`);
      return;
    }
    const lowest = (team: Team): number => {
      const alive = this.towers.filter((t) => t.team === team && t.hp > 0);
      if (!alive.length) return 0;
      return Math.min(...alive.map((t) => t.hp / t.maxHp));
    };
    const a = lowest(0);
    const b = lowest(1);
    if (Math.abs(a - b) < 1e-6) this.finish('draw', `${label} · tower health tied`);
    else this.finish(a > b ? 0 : 1, `${label} · healthier lowest tower`);
  }

  private checkEndConditions(): void {
    for (const tower of this.towers) {
      if (tower.slot === 'king' && tower.hp <= 0) {
        this.crowns[tower.team === 0 ? 1 : 0] = 3;
        this.finish(tower.team === 0 ? 1 : 0, 'King Tower destroyed');
        return;
      }
    }
    if (this.suddenDeath) {
      for (const team of [0, 1] as Team[]) {
        if (this.towers.some((t) => t.team === team && t.hp <= 0)) {
          this.finish(team === 0 ? 1 : 0, 'First tower destroyed');
          return;
        }
      }
    }
    if (this.overtime) {
      for (const team of [0, 1] as Team[]) {
        if (this.towers.some((t) => t.team === team && t.hp <= 0)) {
          this.finish(team === 0 ? 1 : 0, 'Tower destroyed in overtime');
          return;
        }
      }
    }
  }

  private finish(winner: Team | 'draw', reason: string): void {
    if (this.ended) return;
    this.ended = true;
    this.winner = winner;
    this.reason = reason;
    if (winner !== 'draw') this.crowns[winner] = Math.max(this.crowns[winner], this.crowns[winner === 0 ? 1 : 0]);
  }

  // ───────────── Deployment & Spawning ─────────────

  private deployCard(team: Team, card: CardDef, x: number, y: number): void {
    if (card.type === 'building') {
      this.spawnUnit(team, card, x, y, {
        kind: 'building',
        deployTime: card.deployTime ?? 0.7,
        state: 'deploying',
      });
      return;
    }
    if (card.composition && card.composition.length) {
      let offset = -0.42;
      for (const part of card.composition) {
        const def = getCard(part.card);
        for (let i = 0; i < part.count; i++) this.spawnUnit(team, def, x, clamp(y + offset + (i % 2) * 0.05, 1, 31), {
          deployTime: card.deployTime ?? 1.0,
          state: 'deploying',
        });
        offset += 0.84;
      }
      return;
    }
    const offsets = formationOffsets(card.count);
    for (const [dx, dy] of offsets) {
      const px = clamp(x + dx, 0.6, ARENA.W - 0.6);
      const py = clamp(y + dy, 0.6, ARENA.H - 0.6);
      this.spawnUnit(team, card, px, py, {
        deployTime: card.deployTime ?? 1.0,
        state: 'deploying',
      });
    }
  }

  private spawnUnit(
    team: Team,
    card: CardDef,
    x: number,
    y: number,
    opts: {
      kind?: 'troop' | 'building';
      deployTime?: number;
      state?: 'deploying' | 'moving';
      parentId?: string;
      spawnTag?: 'spawn' | 'death';
    } = {},
  ): Unit | null {
    if (this.units.filter((u) => !u.dead).length >= 90) return null;
    if (card.type === 'spell') return null;
    const kind = opts.kind ?? (card.type === 'building' ? 'building' : 'troop');
    const deployTime = opts.deployTime ?? 0.45;
    const unit: Unit = {
      id: `u${this.nextId++}`,
      team,
      cardId: card.id,
      card,
      kind,
      x,
      y,
      hp: card.hp,
      maxHp: card.hp,
      radius: card.radius,
      flying: card.flying === true && kind === 'troop',
      state: deployTime > 0 ? 'deploying' : 'moving',
      deployTimer: deployTime,
      deployTotal: deployTime,
      cooldown: 0,
      attackAnim: 0,
      retargetTimer: 0,
      age: 0,
      lifetime: card.lifetime ?? Infinity,
      spawnTimer: card.spawn ? (card.spawn.firstDelay ?? card.spawn.interval) : 0,
      parentId: opts.parentId,
      spawnTag: opts.spawnTag,
      chargeTime: 0,
      charged: false,
      infernoTime: 0,
      stunTimer: 0,
      slowTimer: 0,
      slowFactor: 1,
      flashTimer: 0,
      dead: false,
      exploded: false,
      baseX: x,
      baseY: y,
    };
    this.units.push(unit);
    return unit;
  }

  private castSpell(team: Team, card: CardDef, x: number, y: number): void {
    const spell = card.spell;
    if (!spell) return;
    if (spell.roll) {
      const dirY = team === 0 ? -1 : 1;
      const p: Projectile = {
        id: this.nextProjectileId++,
        kind: 'log',
        team,
        cardId: card.id,
        x,
        y,
        fromX: x,
        fromY: y,
        toX: x,
        toY: y,
        speed: spell.roll.speed,
        progress: 0,
        radius: spell.roll.width,
        duration: 0,
        remaining: 0,
        damage: card.damage,
        splash: spell.roll.width,
        push: spell.roll.push,
        slowTime: 0,
        stunTime: 0,
        logTraveled: 0,
        logDistance: spell.roll.distance,
        logDirX: 0,
        logDirY: dirY,
        logHit: new Set(),
        dead: false,
      };
      this.projectiles.push(p);
      return;
    }
    this.projectiles.push({
      id: this.nextProjectileId++,
      kind: 'spell',
      team,
      cardId: card.id,
      x,
      y,
      fromX: x,
      fromY: y,
      toX: x,
      toY: y,
      speed: 0,
      progress: 0,
      radius: spell.radius,
      duration: Math.max(0.05, spell.delay),
      remaining: Math.max(0.05, spell.delay),
      damage: card.damage,
      splash: 0,
      push: spell.knockback ?? 0,
      slowTime: 0,
      stunTime: spell.stun ?? 0,
      dead: false,
    });
  }

  // ───────────── Unit Logic ─────────────

  private updateUnit(u: Unit, dt: number): void {
    if (u.flashTimer > 0) u.flashTimer = Math.max(0, u.flashTimer - dt);
    if (u.attackAnim > 0) u.attackAnim = Math.max(0, u.attackAnim - dt);
    if (u.deployTimer > 0) {
      u.deployTimer -= dt;
      u.state = 'deploying';
      if (u.deployTimer <= 0) {
        u.deployTimer = 0;
        u.state = 'moving';
        this.onDeployed(u);
      }
      return;
    }

    u.age += dt;
    if (u.age >= u.lifetime) {
      this.removeUnit(u, false);
      return;
    }

    if (u.stunTimer > 0) {
      u.stunTimer -= dt;
      u.state = 'moving';
      return;
    }
    if (u.slowTimer > 0) {
      u.slowTimer -= dt;
      if (u.slowTimer <= 0) u.slowFactor = 1;
    }

    // Spawner ability on troops and buildings.
    if (u.card.spawn) {
      u.spawnTimer -= dt;
      if (u.spawnTimer <= 0) {
        u.spawnTimer += u.card.spawn.interval;
        const rule = u.card.spawn;
        const alive = this.units.filter((c) => !c.dead && c.parentId === u.id && c.spawnTag === 'spawn').length;
        const room = Math.max(0, (rule.maxAlive ?? 99) - alive);
        const n = Math.min(rule.count, room);
        const child = getCard(rule.card);
        for (let i = 0; i < n; i++) {
          const angle = (i / Math.max(1, n)) * Math.PI * 2 + this.time;
          const r = u.radius + 0.55;
          const px = clamp(u.x + Math.cos(angle) * r, 0.6, ARENA.W - 0.6);
          const py = clamp(u.y + Math.sin(angle) * r * 0.8, 0.6, ARENA.H - 0.6);
          this.spawnUnit(u.team, child, px, py, { deployTime: 0.35, parentId: u.id, spawnTag: 'spawn' });
        }
      }
    }

    if (u.cooldown > 0) u.cooldown = Math.max(0, u.cooldown - dt);

    // Validate target and retarget periodically.
    u.retargetTimer -= dt;
    let target = u.targetId ? this.getTarget(u.targetId) : null;
    if (target && !this.isValidTarget(u, target, u.targetId as string, true)) target = null;
    if (!target || u.retargetTimer <= 0) {
      const chosen = this.chooseTarget(u);
      const chosenId = chosen?.id;
      if (chosenId !== u.targetId) {
        // Changing target resets the charge and inferno ramp.
        if (u.infernoTargetId !== chosenId) u.infernoTime = 0;
        u.infernoTargetId = chosenId;
        u.targetId = chosenId;
      }
      target = chosen;
      u.retargetTimer = 0.25;
    }
    u.targetId = target?.id;
    if (!target) {
      u.state = 'moving';
      u.chargeTime = Math.min(u.card.charge?.time ?? 0, u.chargeTime + dt);
      u.charged = Boolean(u.card.charge && u.chargeTime >= u.card.charge.time);
      return;
    }

    const edgeDist = dist(u.x, u.y, target.x, target.y) - u.radius - target.radius;
    const range = u.card.range;
    if (edgeDist <= range + 0.08) {
      u.state = 'attacking';
      if (u.cooldown <= 0) this.unitAttack(u, target);
    } else {
      u.state = 'moving';
      const charge = u.card.charge;
      if (charge) {
        u.chargeTime = Math.min(charge.time, u.chargeTime + dt);
        u.charged = u.chargeTime >= charge.time;
      }
      const speed = u.card.speed * (u.charged && charge ? charge.speedMultiplier : 1) * (u.slowTimer > 0 ? u.slowFactor : 1);
      const wp = this.groundWaypoint(u, target.x, target.y);
      this.moveUnit(u, wp.x, wp.y, speed * dt);
    }
  }

  private onDeployed(u: Unit): void {
    const card = u.card;
    if (card.deployDamage) {
      this.areaDamage(u.team, u.x, u.y, card.deployDamage.radius, card.deployDamage.damage, card.deployDamage.towerFactor ?? 0, {
        groundOnly: card.target === 'ground',
        hitTowers: false,
      });
      this.addFx('explosion', u.team, u.x, u.y, card.id);
    }
    // Deploy a starting batch for spawner troops (e.g. Witch) right away.
    if (card.spawn && u.kind === 'troop' && (card.spawn.firstDelay ?? 1) <= 1) {
      // spawnTimer handles the first batch shortly after landing.
    }
  }

  private chooseTarget(u: Unit): TargetTarget | null {
    const enemy: Team = u.team === 0 ? 1 : 0;
    if (u.card.target === 'buildings') {
      let best: TargetTarget | null = null;
      let bestD = Infinity;
      for (const t of this.units) {
        if (t.dead || t.hp <= 0 || t.team !== enemy || t.kind !== 'building') continue;
        const d = dist(u.x, u.y, t.x, t.y);
        if (d < bestD) {
          bestD = d;
          best = { id: t.id, x: t.x, y: t.y, radius: t.radius, type: 'unit' };
        }
      }
      if (best) return best;
      return this.nearestTower(u, enemy);
    }
    // Prefer attackable units within sight.
    let best: TargetTarget | null = null;
    let bestD = Infinity;
    for (const t of this.units) {
      if (t.dead || t.hp <= 0 || t.team !== enemy) continue;
      if (!this.matchesClass(u.card.target, t)) continue;
      const d = dist(u.x, u.y, t.x, t.y) - t.radius;
      if (d <= u.card.sight + u.radius && d < bestD) {
        bestD = d;
        best = { id: t.id, x: t.x, y: t.y, radius: t.radius, type: 'unit' };
      }
    }
    if (best) return best;
    return this.nearestTower(u, enemy);
  }

  private nearestTower(u: Unit, enemy: Team): TargetTarget | null {
    let best: TargetTarget | null = null;
    let bestD = Infinity;
    for (const t of this.towers) {
      if (t.team !== enemy || t.hp <= 0) continue;
      // Prefer princess towers over the King Tower when both are roughly equal.
      const lanePenalty = t.slot === 'king' ? 0.4 : 0;
      const d = dist(u.x, u.y, t.x, t.y) + lanePenalty;
      if (d < bestD) {
        bestD = d;
        best = { id: t.id, x: t.x, y: t.y, radius: t.radius, type: 'tower' };
      }
    }
    return best;
  }

  private matchesClass(target: TargetClass, t: Unit): boolean {
    if (t.kind === 'building') return target === 'ground' || target === 'both' || target === 'air';
    if (target === 'both') return true;
    if (target === 'ground') return !t.flying;
    if (target === 'air') return t.flying;
    return true;
  }

  private isValidTarget(u: Unit, target: TargetTarget, id: string, alreadyTargeted: boolean): boolean {
    if (target.type === 'tower') {
      const t = this.towers.find((x) => x.id === id);
      return Boolean(t && t.hp > 0);
    }
    const t = this.units.find((x) => x.id === id);
    if (!t || t.dead || t.hp <= 0 || t.team === u.team) return false;
    if (u.card.target === 'buildings') return t.kind === 'building' || !alreadyTargeted;
    return this.matchesClass(u.card.target, t) || !alreadyTargeted;
  }

  private unitAttack(u: Unit, target: TargetTarget): void {
    const card = u.card;
    u.attackAnim = 0.24;
    const slowed = u.slowTimer > 0 ? u.slowFactor : 1;
    u.cooldown = card.hitSpeed / slowed;

    let damage = card.damage;
    if (card.charge && u.charged) {
      damage *= card.charge.multiplier;
      u.chargeTime = 0;
      u.charged = false;
    }
    if (card.inferno) {
      const ramp = Math.min(1, u.infernoTime / card.inferno.rampTime);
      damage *= 1 + (card.inferno.maxMultiplier - 1) * ramp;
      u.infernoTime += card.hitSpeed;
    }

    if (card.projectileSpeed) {
      const dirX = target.x - u.x;
      const dirY = target.y - u.y;
      const len = Math.hypot(dirX, dirY) || 1;
      this.projectiles.push({
        id: this.nextProjectileId++,
        kind: 'homing',
        team: u.team,
        cardId: card.id,
        x: u.x,
        y: u.y,
        fromX: u.x,
        fromY: u.y,
        toX: target.x,
        toY: target.y,
        targetId: target.id,
        targetType: target.type,
        speed: card.projectileSpeed,
        progress: 0,
        radius: 0.25,
        duration: 0,
        remaining: 0,
        damage,
        splash: card.splash ?? 0,
        push: card.push ?? 0,
        slowFactor: card.slow?.factor,
        slowTime: card.slow?.time ?? 0,
        stunTime: card.stun ?? 0,
        dead: false,
        // store direction in unused log fields? use dedicated push direction computed at impact
        logTraveled: 0,
        logDirX: dirX / len,
        logDirY: dirY / len,
      });
      return;
    }

    const targetUnit = target.type === 'unit' ? this.units.find((x) => x.id === target.id) : undefined;

    // Wall Breakers explode when they connect with a building.
    if (card.explodeOnAttack) {
      this.applySingleHit(u.team, target, damage, card.push ?? 0, card.slow?.factor, card.slow?.time ?? 0, card.stun ?? 0, u.x, u.y);
      if (card.deathDamage) {
        this.areaDamage(u.team, target.x, target.y, card.deathDamage.radius, card.deathDamage.damage, card.deathDamage.towerFactor ?? 0, {
          hitTowers: false,
        });
        this.addFx('explosion', u.team, target.x, target.y, card.id);
      }
      u.exploded = true;
      this.removeUnit(u, true);
      return;
    }

    if (card.splash) {
      if (target.type === 'tower') {
        const tower = this.towers.find((t) => t.id === target.id);
        if (tower && tower.hp > 0) this.damageTower(tower, damage, u.team);
        this.areaDamage(u.team, target.x, target.y, card.splash, damage, 0, {
          hitTowers: false,
          push: card.push ?? 0,
          slowFactor: card.slow?.factor,
          slowTime: card.slow?.time ?? 0,
          stunTime: card.stun ?? 0,
          pushDir: { x: target.x - u.x, y: target.y - u.y },
        });
      } else {
        this.areaDamage(u.team, target.x, target.y, card.splash, damage, 0, {
          hitTowers: false,
          push: card.push ?? 0,
          slowFactor: card.slow?.factor,
          slowTime: card.slow?.time ?? 0,
          stunTime: card.stun ?? 0,
          pushDir: { x: target.x - u.x, y: target.y - u.y },
          excludeId: target.id,
        });
        this.applySingleHit(u.team, target, damage, 0, card.slow?.factor, card.slow?.time ?? 0, card.stun ?? 0, u.x, u.y);
      }
      return;
    }

    this.applySingleHit(u.team, target, damage, card.push ?? 0, card.slow?.factor, card.slow?.time ?? 0, card.stun ?? 0, u.x, u.y);
    if (targetUnit && targetUnit.team === u.team) return;
  }

  private applySingleHit(
    attackerTeam: Team,
    target: TargetTarget,
    damage: number,
    push: number,
    slowFactor: number | undefined,
    slowTime: number,
    stunTime: number,
    fromX: number,
    fromY: number,
  ): void {
    if (target.type === 'tower') {
      const tower = this.towers.find((t) => t.id === target.id);
      if (tower && tower.hp > 0) this.damageTower(tower, damage, attackerTeam);
      return;
    }
    const unit = this.units.find((u) => u.id === target.id);
    if (!unit || unit.dead || unit.team === attackerTeam) return;
    this.damageUnit(unit, damage);
    if (unit.dead) return;
    if (slowFactor !== undefined) this.applySlow(unit, slowFactor, slowTime);
    if (stunTime > 0) unit.stunTimer = Math.max(unit.stunTimer, stunTime);
    if (push > 0 && !unit.flying && unit.kind === 'troop') {
      const dx = unit.x - fromX;
      const dy = unit.y - fromY;
      const len = Math.hypot(dx, dy) || 1;
      this.displace(unit, (dx / len) * push, (dy / len) * push);
    }
  }

  private applySlow(unit: Unit, factor: number, time: number): void {
    if (unit.kind === 'building') return;
    unit.slowFactor = Math.min(unit.slowFactor, factor);
    unit.slowTimer = Math.max(unit.slowTimer, time);
  }

  // ───────────── Movement & Pathfinding ─────────────

  private groundWaypoint(u: Unit, tx: number, ty: number): { x: number; y: number } {
    if (u.flying || u.card.jumpRiver || u.kind === 'building') return { x: tx, y: ty };
    const uSide = u.y < ARENA.RIVER_CENTER ? -1 : 1;
    const tSide = ty < ARENA.RIVER_CENTER ? -1 : 1;
    const onBridge = this.inRiver(ty) && Math.abs(tx - nearestBridge(tx)) <= ARENA.BRIDGE_HALF;
    if (uSide === tSide || onBridge) return { x: tx, y: ty };
    if (this.inRiver(u.y)) {
      // On a bridge: walk straight across, stay centered on the bridge.
      return { x: nearestBridge(u.x), y: ty };
    }
    const bx = nearestBridge(tx);
    // Bridge feet sit safely outside the river band. A unit always reaches the
    // foot's x position before it steps onto the bridge, so it can never be
    // pushed sideways by the river clamp.
    const blueFoot = ARENA.RIVER_BOTTOM + 0.8;
    const redFoot = ARENA.RIVER_TOP - 0.8;
    if (uSide === 1) {
      // Blue walks up from the bottom.
      if (u.y > blueFoot) return { x: bx, y: blueFoot };
      return { x: bx, y: redFoot };
    }
    // Red walks down from the top.
    if (u.y < redFoot) return { x: bx, y: redFoot };
    return { x: bx, y: blueFoot };
  }

  private moveUnit(u: Unit, tx: number, ty: number, step: number): void {
    const dx = tx - u.x;
    const dy = ty - u.y;
    const d = Math.hypot(dx, dy);
    if (d < 1e-6 || step <= 0) return;
    const k = Math.min(step, d) / d;
    u.x += dx * k;
    u.y += dy * k;
    this.constrainUnit(u);
    u.baseX = u.x;
    u.baseY = u.y;
  }

  private constrainUnit(u: Unit): void {
    u.x = clamp(u.x, 0.5, ARENA.W - 0.5);
    u.y = clamp(u.y, 0.5, ARENA.H - 0.5);
    if (u.flying || u.card.jumpRiver || u.kind === 'building') return;
    if (this.inRiver(u.y)) {
      const bx = nearestBridge(u.x);
      const limit = ARENA.BRIDGE_HALF - Math.min(0.35, u.radius * 0.7);
      u.x = clamp(u.x, bx - limit, bx + limit);
    }
    // Do not walk through towers.
    for (const t of this.towers) {
      if (t.hp <= 0) continue;
      const dx = u.x - t.x;
      const dy = u.y - t.y;
      const d = Math.hypot(dx, dy);
      const min = t.radius + u.radius - 0.12;
      if (d < min) {
        const len = d || 1;
        u.x = t.x + (dx / len) * min;
        u.y = t.y + (dy / len) * min;
      }
    }
  }

  private displace(u: Unit, dx: number, dy: number): void {
    u.x += dx;
    u.y += dy;
    this.constrainUnit(u);
  }

  private resolveSeparation(): void {
    const list = this.units.filter((u) => !u.dead && u.deployTimer <= 0);
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (a.flying !== b.flying) continue;
        if (a.kind === 'building' && b.kind === 'building') continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const min = (a.radius + b.radius) * (a.flying ? 0.55 : 0.92);
        if (d >= min || d < 1e-6) continue;
        const overlap = min - d;
        const nx = dx / d;
        const ny = dy / d;
        const aMov = a.kind !== 'building' && !(a.state === 'deploying' && a.deployTimer > 0);
        const bMov = b.kind !== 'building';
        if (aMov && bMov) {
          a.x -= nx * overlap * 0.5;
          a.y -= ny * overlap * 0.5;
          b.x += nx * overlap * 0.5;
          b.y += ny * overlap * 0.5;
        } else if (bMov) {
          b.x += nx * overlap;
          b.y += ny * overlap;
        } else if (aMov) {
          a.x -= nx * overlap;
          a.y -= ny * overlap;
        }
      }
    }
    for (const u of list) {
      if (u.kind === 'troop') this.constrainUnit(u);
    }
  }

  // ───────────── Damage & Abilities ─────────────

  private damageUnit(unit: Unit, damage: number): void {
    if (unit.dead || damage <= 0) return;
    unit.hp -= damage;
    unit.flashTimer = 0.12;
    if (unit.hp <= 0) {
      this.removeUnit(unit, true);
    }
  }

  private removeUnit(unit: Unit, killed: boolean): void {
    if (unit.dead) return;
    unit.dead = true;
    unit.hp = 0;
    if (!killed) return;

    if (unit.card.deathSpawn) {
      const token = getCard(unit.card.deathSpawn.card);
      const count = unit.card.deathSpawn.count;
      const spread = unit.card.deathSpawn.spread ?? 1.1;
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + this.time;
        const r = count === 1 ? 0.3 : spread * (0.55 + 0.45 * this.rand());
        const px = clamp(unit.x + Math.cos(angle) * r, 0.7, ARENA.W - 0.7);
        const py = clamp(unit.y + Math.sin(angle) * r, 0.7, ARENA.H - 0.7);
        this.spawnUnit(unit.team, token, px, py, { deployTime: 0.35, parentId: unit.id, spawnTag: 'death' });
      }
    }

    if (unit.card.deathDamage && !unit.exploded) {
      const dd = unit.card.deathDamage;
      this.areaDamage(unit.team, unit.x, unit.y, dd.radius, dd.damage, dd.towerFactor ?? 0, { hitTowers: true });
      this.addFx('explosion', unit.team, unit.x, unit.y, unit.cardId);
    }
  }

  private damageTower(tower: Tower, damage: number, attackerTeam: Team): void {
    if (tower.hp <= 0 || damage <= 0) return;
    tower.hp -= damage;
    tower.flashTimer = 0.14;
    if (tower.slot === 'king' && !tower.active) {
      tower.active = true;
      this.addFx('kingActivate', tower.team, tower.x, tower.y);
    }
    if (tower.hp <= 0) {
      tower.hp = 0;
      tower.targetId = undefined;
      tower.cooldown = 0;
      const owner = tower.team;
      const enemy = owner === 0 ? 1 : 0;
      if (tower.slot === 'king') {
        this.crowns[enemy] = 3;
      } else {
        this.crowns[enemy] = Math.min(2, this.crowns[enemy] + 1);
        const king = this.towers.find((t) => t.team === owner && t.slot === 'king');
        if (king && king.hp > 0 && !king.active) {
          king.active = true;
          this.addFx('kingActivate', king.team, king.x, king.y);
        }
      }
      this.addFx('towerDown', enemy, tower.x, tower.y, tower.slot);
      // Units targeting this tower will retarget on their next update.
    }
  }

  /**
   * Area damage. Radius is measured from the blast center to the target's edge.
   * towerFactor scales damage dealt to towers; 0 disables tower damage.
   */
  private areaDamage(
    attackerTeam: Team,
    x: number,
    y: number,
    radius: number,
    damage: number,
    towerFactor: number,
    opts: {
      groundOnly?: boolean;
      buildingsOnly?: boolean;
      hitTowers?: boolean;
      push?: number;
      slowFactor?: number;
      slowTime?: number;
      stunTime?: number;
      pushDir?: { x: number; y: number };
      excludeId?: string;
    } = {},
  ): void {
    const enemy: Team = attackerTeam === 0 ? 1 : 0;
    for (const unit of [...this.units]) {
      if (unit.dead || unit.hp <= 0 || unit.team !== enemy) continue;
      if (opts.excludeId && unit.id === opts.excludeId) continue;
      if (opts.buildingsOnly && unit.kind !== 'building') continue;
      if (opts.groundOnly && unit.flying) continue;
      if (dist(x, y, unit.x, unit.y) > radius + unit.radius) continue;
      this.damageUnit(unit, damage * (opts.buildingsOnly && unit.kind !== 'building' ? 0 : 1));
      if (unit.dead) continue;
      if (opts.slowFactor !== undefined) this.applySlow(unit, opts.slowFactor, opts.slowTime ?? 0);
      if (opts.stunTime) unit.stunTimer = Math.max(unit.stunTimer, opts.stunTime);
      if (opts.push && !unit.flying && unit.kind === 'troop') {
        let dx = unit.x - x;
        let dy = unit.y - y;
        if (opts.pushDir) {
          dx = opts.pushDir.x;
          dy = opts.pushDir.y;
        }
        const len = Math.hypot(dx, dy) || 1;
        this.displace(unit, (dx / len) * opts.push, (dy / len) * opts.push);
      }
    }
    if (opts.hitTowers !== false && towerFactor > 0) {
      for (const tower of this.towers) {
        if (tower.team !== enemy || tower.hp <= 0) continue;
        if (dist(x, y, tower.x, tower.y) <= radius + tower.radius) {
          this.damageTower(tower, damage * towerFactor, attackerTeam);
        }
      }
    }
  }

  // ───────────── Projectiles ─────────────

  private updateProjectile(p: Projectile, dt: number): void {
    if (p.kind === 'spell') {
      p.remaining -= dt;
      p.progress = clamp(1 - p.remaining / p.duration, 0, 1);
      if (p.remaining <= 0) {
        this.impactSpell(p);
        p.dead = true;
      }
      return;
    }
    if (p.kind === 'log') {
      this.updateLog(p, dt);
      return;
    }
    if (p.kind !== 'homing') return;

    // Homing projectile follows a live target; otherwise it flies to the last spot.
    let tx = p.toX;
    let ty = p.toY;
    let alive = false;
    if (p.targetType === 'tower') {
      const t = this.towers.find((x) => x.id === p.targetId);
      if (t && t.hp > 0) {
        alive = true;
        tx = t.x;
        ty = t.y;
      }
    } else if (p.targetId) {
      const u = this.units.find((x) => x.id === p.targetId);
      if (u && !u.dead && u.hp > 0) {
        alive = true;
        tx = u.x;
        ty = u.y;
      }
    }
    p.toX = tx;
    p.toY = ty;
    const total = dist(p.fromX, p.fromY, tx, ty);
    const dx = tx - p.x;
    const dy = ty - p.y;
    const d = Math.hypot(dx, dy);
    const move = p.speed * dt;
    if (d <= move + 0.05) {
      p.x = tx;
      p.y = ty;
      p.progress = 1;
      this.impactHoming(p, alive);
      p.dead = true;
    } else {
      p.x += (dx / d) * move;
      p.y += (dy / d) * move;
      p.progress = total > 1e-6 ? clamp(1 - d / total, 0, 1) : 1;
    }
  }

  private impactHoming(p: Projectile, targetAlive: boolean): void {
    const hitX = p.toX;
    const hitY = p.toY;
    const pushDir = { x: p.logDirX ?? 0, y: p.logDirY ?? 0 };
    if (p.targetType === 'tower' && targetAlive) {
      const tower = this.towers.find((t) => t.id === p.targetId);
      if (tower && tower.hp > 0) {
        if (p.cardId === 'princess_tower' || p.cardId === 'king_tower') {
          this.damageTower(tower, p.damage, p.team);
        } else {
          this.damageTower(tower, p.damage, p.team);
          if (p.splash > 0) {
            this.areaDamage(p.team, hitX, hitY, p.splash, p.damage, 0, {
              hitTowers: false,
              push: p.push,
              slowFactor: p.slowFactor,
              slowTime: p.slowTime,
              stunTime: p.stunTime,
              pushDir,
            });
          }
        }
      }
      return;
    }
    if (!targetAlive) {
      if (p.splash > 0) {
        this.areaDamage(p.team, hitX, hitY, p.splash, p.damage, 0, {
          hitTowers: false,
          push: p.push,
          slowFactor: p.slowFactor,
          slowTime: p.slowTime,
          stunTime: p.stunTime,
          pushDir,
        });
      }
      return;
    }
    if (p.splash > 0) {
      this.areaDamage(p.team, hitX, hitY, p.splash, p.damage, 0, {
        hitTowers: false,
        push: p.push,
        slowFactor: p.slowFactor,
        slowTime: p.slowTime,
        stunTime: p.stunTime,
        pushDir,
      });
      // Air-only? No splash unit in the set is air-only. Target is always included by the area hit.
      return;
    }
    if (!p.targetId) return;
    const unit = this.units.find((u) => u.id === p.targetId);
    if (unit && !unit.dead && unit.hp > 0) {
      this.damageUnit(unit, p.damage);
      if (unit.dead) return;
      if (p.slowFactor !== undefined) this.applySlow(unit, p.slowFactor, p.slowTime);
      if (p.stunTime > 0) unit.stunTimer = Math.max(unit.stunTimer, p.stunTime);
      if (p.push > 0 && !unit.flying && unit.kind === 'troop') {
        const len = Math.hypot(pushDir.x, pushDir.y) || 1;
        this.displace(unit, (pushDir.x / len) * p.push, (pushDir.y / len) * p.push);
      }
    }
  }

  private impactSpell(p: Projectile): void {
    const card = CARD_MAP[p.cardId];
    const spell = card?.spell;
    if (!card || !spell) return;
    this.addFx('spell', p.team, p.x, p.y, p.cardId);
    if (spell.zone) {
      this.zones.push({
        id: `z${this.nextId++}`,
        team: p.team,
        cardId: card.id,
        x: p.x,
        y: p.y,
        radius: spell.zone.groundOnly ? spell.radius : spell.radius,
        remaining: spell.zone.duration,
        duration: spell.zone.duration,
        dps: spell.zone.dps,
        towerFactor: spell.towerFactor,
        slowFactor: spell.zone.slowFactor,
        slowTime: 0.5,
        groundOnly: Boolean(spell.zone.groundOnly),
        tickTimer: 0,
        kind: 'zone',
      });
    }
    if (spell.graveyard) {
      this.fields.push({
        id: `f${this.nextId++}`,
        team: p.team,
        cardId: card.id,
        x: p.x,
        y: p.y,
        radius: spell.graveyard.radius,
        remaining: spell.graveyard.duration,
        duration: spell.graveyard.duration,
        timer: 0.15,
        interval: spell.graveyard.interval,
        spawnCard: spell.graveyard.card,
        kind: 'field',
      });
    }
    if (!spell.noImpactDamage) {
      this.areaDamage(p.team, p.x, p.y, spell.radius, card.damage, spell.towerFactor, {
        hitTowers: true,
        stunTime: spell.stun ?? 0,
        push: spell.knockback ?? 0,
      });
      if (spell.stun) {
        // Zap-style spells also reset tower attack timers.
        for (const t of this.towers) {
          if (t.team !== p.team && t.hp > 0) t.cooldown = Math.max(t.cooldown, spell.stun);
        }
      }
    }
  }

  private updateLog(p: Projectile, dt: number): void {
    const move = p.speed * dt;
    const dx = p.logDirX ?? 0;
    const dy = p.logDirY ?? 1;
    const half = (p.radius ?? 1.1) * 0.48;
    p.x += dx * move;
    p.y += dy * move;
    p.logTraveled = (p.logTraveled ?? 0) + move;
    p.progress = clamp((p.logTraveled ?? 0) / (p.logDistance ?? 1), 0, 1);
    const enemy: Team = p.team === 0 ? 1 : 0;
    const centerY = p.y;

    // Logs stop if they run into the river outside a bridge.
    if (this.inRiver(centerY) && Math.abs(p.x - nearestBridge(p.x)) > ARENA.BRIDGE_HALF) {
      p.dead = true;
      return;
    }
    // Logs also drop off at the edge of the arena.
    if (p.y < 1.2 || p.y > ARENA.H - 1.2) {
      p.dead = true;
      return;
    }

    const hit = p.logHit as Set<string>;
    for (const unit of [...this.units]) {
      if (unit.dead || unit.hp <= 0 || unit.team !== enemy || unit.flying || unit.kind === 'building') continue;
      if (hit.has(unit.id)) continue;
      if (Math.abs(unit.x - p.x) <= half + unit.radius && Math.abs(unit.y - p.y) <= 1.05) {
        hit.add(unit.id);
        this.damageUnit(unit, p.damage);
        if (!unit.dead) this.displace(unit, 0, dy * p.push);
      }
    }
    for (const tower of this.towers) {
      if (tower.team !== enemy || tower.hp <= 0) continue;
      if (hit.has(tower.id)) continue;
      if (Math.abs(tower.x - p.x) <= half + tower.radius && Math.abs(tower.y - p.y) <= 0.45 + tower.radius) {
        hit.add(tower.id);
        this.damageTower(tower, p.damage * 0.35, p.team);
      }
    }
    if ((p.logTraveled ?? 0) >= (p.logDistance ?? 0)) p.dead = true;
  }

  // ───────────── Zones & Spawn Fields ─────────────

  private updateZone(zone: Zone, dt: number): void {
    zone.remaining -= dt;
    zone.tickTimer -= dt;
    if (zone.tickTimer > 0) return;
    const tick = 0.25;
    zone.tickTimer += tick;
    const dmg = zone.dps * tick;
    const enemy: Team = zone.team === 0 ? 1 : 0;
    for (const unit of [...this.units]) {
      if (unit.dead || unit.team !== enemy) continue;
      if (zone.groundOnly && unit.flying) continue;
      if (dist(zone.x, zone.y, unit.x, unit.y) > zone.radius + unit.radius) continue;
      this.damageUnit(unit, dmg);
      if (zone.slowFactor !== undefined && !unit.dead) this.applySlow(unit, zone.slowFactor, zone.slowTime);
    }
    if (zone.towerFactor > 0) {
      for (const tower of this.towers) {
        if (tower.team !== enemy || tower.hp <= 0) continue;
        if (dist(zone.x, zone.y, tower.x, tower.y) <= zone.radius + tower.radius) {
          this.damageTower(tower, dmg * zone.towerFactor, zone.team);
        }
      }
    }
  }

  private updateField(field: SpawnField, dt: number): void {
    field.remaining -= dt;
    field.timer -= dt;
    if (field.remaining <= 0) return;
    while (field.timer <= 0) {
      field.timer += field.interval;
      const token = getCard(field.spawnCard);
      const angle = this.rand() * Math.PI * 2;
      const r = Math.sqrt(this.rand()) * field.radius * 0.85;
      const px = clamp(field.x + Math.cos(angle) * r, 0.7, ARENA.W - 0.7);
      const py = clamp(field.y + Math.sin(angle) * r, 0.7, ARENA.H - 0.7);
      if (this.inRiver(py) && Math.abs(px - nearestBridge(px)) > ARENA.BRIDGE_HALF) continue;
      this.spawnUnit(field.team, token, px, py, { deployTime: 0.4, spawnTag: 'spawn', parentId: field.id });
    }
  }

  // ───────────── Towers ─────────────

  private updateTower(tower: Tower, dt: number): void {
    if (tower.hp <= 0) return;
    if (!tower.active) {
      tower.targetId = undefined;
      return;
    }
    tower.retargetTimer -= dt;
    let target = tower.targetId ? this.units.find((u) => u.id === tower.targetId) : undefined;
    if (target && (target.dead || target.hp <= 0 || target.team === tower.team)) target = undefined;
    if (target) {
      const d = dist(tower.x, tower.y, target.x, target.y) - target.radius - tower.radius;
      if (d > tower.range) target = undefined;
    }
    if (!target || tower.retargetTimer <= 0) {
      let best: Unit | undefined;
      let bestD = Infinity;
      for (const u of this.units) {
        if (u.dead || u.hp <= 0 || u.team === tower.team || u.deployTimer > 0) continue;
        const d = dist(tower.x, tower.y, u.x, u.y) - u.radius - tower.radius;
        if (d <= tower.range && d < bestD) {
          bestD = d;
          best = u;
        }
      }
      target = best;
      tower.retargetTimer = 0.2;
    }
    tower.targetId = target?.id;
    if (!target || tower.cooldown > 0) return;
    const slow = 1;
    tower.cooldown = tower.hitSpeed / slow;
    const isKing = tower.slot === 'king';
    this.projectiles.push({
      id: this.nextProjectileId++,
      kind: 'homing',
      team: tower.team,
      cardId: isKing ? 'king_tower' : 'princess_tower',
      x: tower.x,
      y: tower.y,
      fromX: tower.x,
      fromY: tower.y,
      toX: target.x,
      toY: target.y,
      targetId: target.id,
      targetType: 'unit',
      speed: 13,
      progress: 0,
      radius: 0.3,
      duration: 0,
      remaining: 0,
      damage: tower.damage,
      splash: 0,
      push: 0,
      slowFactor: undefined,
      slowTime: 0,
      stunTime: 0,
      dead: false,
      logTraveled: 0,
      logDirX: 0,
      logDirY: 0,
    });
  }

  // ───────────── Target Helpers ─────────────

  private getTarget(id: string): TargetTarget | null {
    if (id.startsWith('t')) {
      const t = this.towers.find((x) => x.id === id);
      if (t && t.hp > 0) return { id: t.id, x: t.x, y: t.y, radius: t.radius, type: 'tower' };
      return null;
    }
    const u = this.units.find((x) => x.id === id);
    if (u && !u.dead && u.hp > 0) return { id: u.id, x: u.x, y: u.y, radius: u.radius, type: 'unit' };
    return null;
  }

  private addFx(kind: FxKind, team: Team, x: number, y: number, cardId?: string, text?: string): void {
    this.fx.push({ id: this.nextFxId++, kind, team, x, y, cardId, text });
  }

  private rand(): number {
    // mulberry32
    this.rngState = (this.rngState + 0x6d2b79f5) >>> 0;
    let t = this.rngState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  // ───────────── Snapshot ─────────────

  snapshot(): BattleSnapshot {
    const towers: TowerView[] = this.towers.map((t) => ({
      id: t.id,
      team: t.team,
      slot: t.slot,
      x: t.x,
      y: t.y,
      hp: Math.max(0, Math.round(t.hp)),
      maxHp: t.maxHp,
      active: t.active,
      targetId: t.targetId,
      cooldown: t.cooldown,
      flash: t.flashTimer > 0,
    }));
    const units: UnitView[] = this.units
      .filter((u) => !u.dead && u.hp > 0)
      .map((u) => {
        const slowed = u.slowTimer > 0 ? u.slowFactor : 1;
        const interval = u.card.hitSpeed / slowed;
        return {
          id: u.id,
          team: u.team,
          cardId: u.cardId,
          kind: u.kind,
          x: u.x,
          y: u.y,
          hp: Math.max(0, Math.ceil(u.hp)),
          maxHp: u.maxHp,
          radius: u.radius,
          flying: u.flying,
          state: u.state,
          deployProgress: u.deployTimer > 0 ? clamp(1 - u.deployTimer / Math.max(0.01, u.deployTotal), 0, 1) : 1,
          attackProgress: u.state === 'attacking' ? clamp(1 - u.cooldown / Math.max(0.05, interval), 0, 1) : 0,
          targetId: u.targetId,
          charged: u.charged || undefined,
          stunned: u.stunTimer > 0 || undefined,
          slowed: u.slowTimer > 0 || undefined,
          flash: u.flashTimer > 0 || undefined,
          spawned: Boolean(u.parentId) || undefined,
        };
      });
    const projectiles: ProjectileView[] = this.projectiles
      .filter((p) => !p.dead)
      .map((p) => ({
        id: String(p.id),
        kind: p.kind,
        team: p.team,
        cardId: p.cardId,
        x: p.x,
        y: p.y,
        fromX: p.fromX,
        fromY: p.fromY,
        toX: p.toX,
        toY: p.toY,
        progress: p.progress,
        radius: p.radius,
        remaining: p.kind === 'log' ? undefined : p.kind === 'spell' ? p.remaining : undefined,
        duration: p.kind === 'spell' ? p.duration : undefined,
      }));
    for (const zone of this.zones) {
      projectiles.push({
        id: zone.id,
        kind: 'zone',
        team: zone.team,
        cardId: zone.cardId,
        x: zone.x,
        y: zone.y,
        fromX: zone.x,
        fromY: zone.y,
        toX: zone.x,
        toY: zone.y,
        progress: clamp(1 - zone.remaining / zone.duration, 0, 1),
        radius: zone.radius,
        remaining: Math.max(0, zone.remaining),
        duration: zone.duration,
      });
    }
    for (const field of this.fields) {
      projectiles.push({
        id: field.id,
        kind: 'zone',
        team: field.team,
        cardId: field.cardId,
        x: field.x,
        y: field.y,
        fromX: field.x,
        fromY: field.y,
        toX: field.x,
        toY: field.y,
        progress: clamp(1 - field.remaining / field.duration, 0, 1),
        radius: field.radius,
        remaining: Math.max(0, field.remaining),
        duration: field.duration,
      });
    }
    return {
      time: this.time,
      timeLeft: Math.max(0, this.timeLeft),
      overtime: this.overtime,
      ended: this.ended,
      winner: this.winner,
      reason: this.reason,
      crowns: [this.crowns[0], this.crowns[1]],
      elixir: [this.elixir[0], this.elixir[1]],
      elixirRate: this.lastElixirRate,
      hand: [this.hands[0].slice(), this.hands[1].slice()],
      nextCard: [this.queues[0][0], this.queues[1][0]],
      towers,
      units,
      projectiles,
      fx: this.fx.slice(),
      suddenDeath: this.suddenDeath,
      totalUnits: units.length,
    };
  }

  /** Snapshot for broadcast. Clears one-shot effects after copying them. */
  consumeSnapshot(): BattleSnapshot {
    const snap = this.snapshot();
    this.fx = [];
    return snap;
  }
}

type TargetTarget = { id: string; x: number; y: number; radius: number; type: 'unit' | 'tower' };

function nearestBridge(x: number): number {
  return Math.abs(x - ARENA.BRIDGES[0]) <= Math.abs(x - ARENA.BRIDGES[1]) ? ARENA.BRIDGES[0] : ARENA.BRIDGES[1];
}

function formationOffsets(count: number): Array<[number, number]> {
  if (count <= 1) return [[0, 0]];
  const out: Array<[number, number]> = [];
  if (count === 2) {
    out.push([-0.42, -0.18], [0.42, 0.18]);
    return out;
  }
  if (count === 3) {
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 - Math.PI / 2;
      out.push([Math.cos(a) * 0.52, Math.sin(a) * 0.52]);
    }
    return out;
  }
  if (count <= 8) {
    const r = count <= 5 ? 0.62 : 0.82;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 - Math.PI / 2;
      out.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    return out;
  }
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const r = 0.35 + 1.05 * Math.sqrt((i + 0.35) / count);
    const a = i * golden;
    out.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  return out;
}

function fail<T = never>(code: string, message: string): Ack<T> {
  return { ok: false, error: { code, message } };
}

export { nearestBridge, dist as tileDistance, clamp as clampValue };
