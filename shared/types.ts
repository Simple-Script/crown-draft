export type Team = 0 | 1;

export type GameModeId =
  | 'triple'
  | 'mega'
  | 'classic'
  | 'sudden'
  | 'random'
  | 'mirror'
  | 'double';

export type CardType = 'troop' | 'building' | 'spell';
export type Rarity = 'common' | 'rare' | 'epic' | 'legendary';
export type TargetClass = 'ground' | 'air' | 'both' | 'buildings' | 'none';

export interface SpawnRule {
  card: string;
  count: number;
  interval: number;
  firstDelay?: number;
  maxAlive?: number;
  /** Spawns on the unit's position instead of around a building. */
  death?: boolean;
}

export interface ZoneRule {
  duration: number;
  dps: number;
  slowFactor?: number;
  groundOnly?: boolean;
  buildingsOnly?: boolean;
}

export interface SpellRule {
  radius: number;
  towerFactor: number;
  delay: number;
  stun?: number;
  knockback?: number;
  /** Direct damage is skipped when a zone, graveyard, or roll handles it. */
  noImpactDamage?: boolean;
  zone?: ZoneRule;
  graveyard?: {
    card: string;
    interval: number;
    duration: number;
    radius: number;
  };
  roll?: {
    distance: number;
    speed: number;
    width: number;
    push: number;
  };
}

export interface CardDef {
  id: string;
  name: string;
  cost: number;
  type: CardType;
  rarity: Rarity;
  emoji: string;
  color: string;
  accent: string;
  tagline: string;
  description: string;
  /** Set for tokens that are spawned by other cards. */
  hidden?: boolean;
  /** Excluded from the Mega Draft pool. */
  megaExcluded?: boolean;
  hp: number;
  damage: number;
  hitSpeed: number;
  /** Tiles per second. */
  speed: number;
  /** Attack range in tiles, measured edge to edge. */
  range: number;
  /** Aggro range in tiles. */
  sight: number;
  target: TargetClass;
  count: number;
  radius: number;
  flying?: boolean;
  splash?: number;
  projectileSpeed?: number;
  mass?: number;
  deployTime?: number;
  lifetime?: number;
  deployAnywhere?: boolean;
  jumpRiver?: boolean;
  explodeOnAttack?: boolean;
  formation?: 'ring' | 'tight';
  push?: number;
  slow?: { factor: number; time: number };
  stun?: number;
  charge?: { time: number; multiplier: number; speedMultiplier: number };
  inferno?: { maxMultiplier: number; rampTime: number };
  spawn?: SpawnRule;
  deathSpawn?: { card: string; count: number; spread?: number };
  deathDamage?: { damage: number; radius: number; towerFactor?: number };
  deployDamage?: { damage: number; radius: number; towerFactor?: number };
  composition?: { card: string; count: number }[];
  spell?: SpellRule;
}

export interface TowerView {
  id: string;
  team: Team;
  slot: 'left' | 'right' | 'king';
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  active: boolean;
  targetId?: string;
  cooldown: number;
  flash: boolean;
}

export interface UnitView {
  id: string;
  team: Team;
  cardId: string;
  kind: 'troop' | 'building';
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  radius: number;
  flying: boolean;
  state: 'deploying' | 'moving' | 'attacking';
  deployProgress: number;
  attackProgress: number;
  targetId?: string;
  charged?: boolean;
  stunned?: boolean;
  slowed?: boolean;
  flash?: boolean;
  spawned?: boolean;
}

export type ProjectileKind = 'homing' | 'spell' | 'log' | 'zone';

export interface ProjectileView {
  id: string;
  kind: ProjectileKind;
  team: Team;
  cardId: string;
  x: number;
  y: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  /** 0..1, used for spell telegraphs and homing interpolation. */
  progress: number;
  radius?: number;
  remaining?: number;
  duration?: number;
}

export type FxKind = 'deploy' | 'spell' | 'towerDown' | 'kingActivate' | 'explosion' | 'damage';

export interface FxEvent {
  id: number;
  kind: FxKind;
  x: number;
  y: number;
  team: Team;
  cardId?: string;
  text?: string;
}

export interface BattleSnapshot {
  time: number;
  timeLeft: number;
  overtime: boolean;
  ended: boolean;
  winner: Team | 'draw' | null;
  reason?: string;
  crowns: [number, number];
  elixir: [number, number];
  elixirRate: number;
  hand: [string[], string[]];
  nextCard: [string, string];
  towers: TowerView[];
  units: UnitView[];
  projectiles: ProjectileView[];
  fx: FxEvent[];
  suddenDeath?: boolean;
  totalUnits?: number;
}

export type Phase = 'lobby' | 'deckbuild' | 'draft' | 'battle' | 'result';

export interface PlayerPublic {
  id: string;
  name: string;
  team: Team;
  connected: boolean;
  ready: boolean;
  confirmed: boolean;
  deckCount: number;
  deck?: string[];
}

export interface DraftPublic {
  kind: 'triple' | 'mega' | 'mirror';
  round: number;
  totalRounds: number;
  yourOffers: string[][] | null;
  opponentOffers: string[][] | null;
  /** Shared pool for Mega Draft. */
  pool?: string[];
  removed?: string[];
  /** The pick in each completed round for each team. */
  picks: [string[], string[]];
  /** Current round resolved picks; hidden while the opponent still thinks. */
  revealedCurrent: [string | null, string | null];
  turnTeam?: Team;
  sequence?: Team[];
  poolPick?: { team: Team; cardId: string }[];
  yourTurn?: boolean;
  youPicked: boolean;
  opponentPicked: boolean;
  deadline: number;
}

export interface ResultPublic {
  winner: Team | 'draw';
  reason: string;
  crowns: [number, number];
}

export interface RoomPublic {
  code: string;
  mode: GameModeId;
  phase: Phase;
  hostTeam: Team;
  players: [PlayerPublic | null, PlayerPublic | null];
  yourTeam: Team;
  createdAt: number;
  expiresAt: number;
  draft?: DraftPublic;
  battle?: BattleSnapshot;
  result?: ResultPublic;
  rematchVotes?: [boolean, boolean];
}

export interface RoomSummary {
  code: string;
  mode: GameModeId;
  phase: Phase;
  hostTeam: Team;
  createdAt: number;
  expiresAt: number;
  players: (PlayerPublic | null)[];
}

export interface ServerError {
  code: string;
  message: string;
}

export interface Ack<T = undefined> {
  ok: boolean;
  data?: T;
  error?: ServerError;
}

export interface ModeInfo {
  id: GameModeId;
  name: string;
  shortName: string;
  badge: string;
  description: string;
  players: string;
  format: string;
  accent: string;
  emoji: string;
}

export const MODES: ModeInfo[] = [
  {
    id: 'triple',
    name: 'Triple Draft',
    shortName: 'Triple',
    badge: '8 ROUNDS · 3 CHOICES',
    description: 'Pick one of three cards each round. You see your opponent’s offers, but not their pick until you both lock in.',
    players: '2 players',
    format: '8 picks · 3 offers',
    accent: '#ffb21c',
    emoji: '⚔️',
  },
  {
    id: 'mega',
    name: 'Mega Draft',
    shortName: 'Mega',
    badge: 'SHARED 36-CARD POOL',
    description: 'One pool, two decks. Take turns picking in snake order. Every card you take is gone for your rival.',
    players: '2 players',
    format: 'Snake draft · 16 picks',
    accent: '#a75cff',
    emoji: '👑',
  },
  {
    id: 'classic',
    name: 'Classic 1v1',
    shortName: 'Classic',
    badge: 'BUILD ANY DECK',
    description: 'Build an 8-card deck from the full library. Battle starts as soon as both players confirm.',
    players: '2 players',
    format: '8 cards · full library',
    accent: '#31b8ff',
    emoji: '🛡️',
  },
  {
    id: 'sudden',
    name: 'Sudden Death Draft',
    shortName: 'Sudden Death',
    badge: 'FIRST TOWER WINS',
    description: 'Triple Draft into sudden death. The first player to destroy a tower wins instantly.',
    players: '2 players',
    format: 'Triple Draft · 1 tower wins',
    accent: '#ff5e5e',
    emoji: '💀',
  },
  {
    id: 'random',
    name: 'Random Deck',
    shortName: 'Random',
    badge: 'INSTANT BATTLE',
    description: 'No drafting. Both players get a random, balanced 8-card deck and the battle begins right away.',
    players: '2 players',
    format: 'Random decks · instant',
    accent: '#2fd18b',
    emoji: '🎲',
  },
  {
    id: 'mirror',
    name: 'Mirror Draft',
    shortName: 'Mirror',
    badge: 'SAME CARDS · SAME CHANCES',
    description: 'Take turns choosing from three shared offers. Each pick goes straight into both decks.',
    players: '2 players',
    format: '8 rounds · identical decks',
    accent: '#ff8a3d',
    emoji: '🪞',
  },
  {
    id: 'double',
    name: 'Double Elixir Draft',
    shortName: 'Double Elixir',
    badge: '2× ELIXIR · TRIPLE DRAFT',
    description: 'Triple Draft with elixir flowing twice as fast. Big pushes, faster answers, no slow openings.',
    players: '2 players',
    format: 'Triple Draft · 2× elixir',
    accent: '#e857ff',
    emoji: '⚡',
  },
];

export const MODE_MAP: Record<GameModeId, ModeInfo> = Object.fromEntries(
  MODES.map((m) => [m.id, m]),
) as Record<GameModeId, ModeInfo>;

export const DECK_SIZE = 8;
