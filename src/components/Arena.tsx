import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from 'react';
import { ARENA, CARD_MAP, type BattleSnapshot, type FxEvent, type Team, type TowerView, type UnitView } from '../shared-alias';

interface ArenaProps {
  battle: BattleSnapshot;
  yourTeam: Team;
  selectedCardId: string | null;
  onDeploy: (x: number, y: number) => void;
  onInvalid: (message: string) => void;
}

interface PlacementCheck {
  ok: boolean;
  message?: string;
  radius: number;
}

const BRIDGES = ARENA.BRIDGES;

function nearestBridge(x: number): number {
  return Math.abs(x - BRIDGES[0]) <= Math.abs(x - BRIDGES[1]) ? BRIDGES[0] : BRIDGES[1];
}

function inRiver(y: number): boolean {
  return y > ARENA.RIVER_TOP && y < ARENA.RIVER_BOTTOM;
}

/** Client-side pre-check for instant feedback. The server repeats all checks authoritatively. */
function checkPlacement(cardId: string, team: Team, x: number, y: number, towers: TowerView[]): PlacementCheck {
  const card = CARD_MAP[cardId];
  if (!card) return { ok: false, message: 'Unknown card.', radius: 0.5 };
  const radius = card.type === 'spell' ? (card.spell?.radius ?? 1) : 0.95;

  if (!Number.isFinite(x) || !Number.isFinite(y)) return { ok: false, message: 'Invalid position.', radius };
  if (x < 0.5 || x > ARENA.W - 0.5 || y < 0.5 || y > ARENA.H - 0.5) {
    return { ok: false, message: 'Deploy inside the arena.', radius };
  }
  if (card.type === 'spell') {
    if (card.id === 'the_log') {
      const own = team === 0 ? y >= ARENA.BLUE_DEPLOY_Y : y <= ARENA.RED_DEPLOY_Y;
      if (!own) return { ok: false, message: 'The Log must be placed on your side of the arena.', radius };
    }
    if (inRiver(y) && Math.abs(x - nearestBridge(x)) > ARENA.BRIDGE_HALF + 0.5) {
      return { ok: false, message: 'Spells cannot target the river.', radius };
    }
    return { ok: true, radius };
  }
  if (inRiver(y)) return { ok: false, message: 'Troops cannot be deployed in the river.', radius };
  const ownHalf = team === 0 ? y >= ARENA.BLUE_DEPLOY_Y : y <= ARENA.RED_DEPLOY_Y;
  if (!ownHalf) {
    const enemy: Team = team === 0 ? 1 : 0;
    const lane = x < 9 ? 'left' : 'right';
    const towerDown = towers.some((t) => t.team === enemy && t.slot === lane && t.hp <= 0);
    const forward = team === 0 ? y >= ARENA.FORWARD_Y : y <= ARENA.H - ARENA.FORWARD_Y;
    if (!(towerDown && forward)) {
      return {
        ok: false,
        message: towerDown
          ? 'You can only advance into the open lane.'
          : 'Deploy on your side. Destroy an enemy Princess Tower to open that lane.',
        radius,
      };
    }
  }
  if (x < 0.9 || x > ARENA.W - 0.9 || y < 0.9 || y > ARENA.H - 0.9) {
    return { ok: false, message: 'Too close to the arena edge.', radius };
  }
  for (const tower of towers) {
    if (tower.hp > 0 && Math.hypot(x - tower.x, y - tower.y) < (tower.slot === 'king' ? 1.45 : 1.1) + 0.55) {
      return { ok: false, message: 'You cannot deploy on top of a tower.', radius };
    }
  }
  return { ok: true, radius };
}

function Tower({ tower, team }: { tower: TowerView; team: Team }) {
  const isKing = tower.slot === 'king';
  const destroyed = tower.hp <= 0;
  const hpPct = Math.max(0, Math.min(100, (tower.hp / tower.maxHp) * 100));
  return (
    <div
      className={`tower team-${team} ${isKing ? 'king' : 'princess'} ${destroyed ? 'destroyed' : ''} ${tower.active ? 'active' : 'inactive'} ${tower.flash ? 'hit' : ''}`}
      style={{ left: `${(tower.x / ARENA.W) * 100}%`, top: `${(tower.y / ARENA.H) * 100}%`, zIndex: destroyed ? 4 : 40 + Math.round(tower.y * 3) }}
      title={`${team === 0 ? 'Blue' : 'Red'} ${isKing ? 'King Tower' : 'Princess Tower'} · ${tower.hp}/${tower.maxHp}`}
      data-testid={`tower-${tower.id}`}
      data-hp={tower.hp}
    >
      <div className="tower-hp">
        <i style={{ width: `${hpPct}%` }} />
        <span>{tower.hp > 0 ? tower.hp : 'DOWN'}</span>
      </div>
      <div className="tower-art">
        <div className="tower-top">
          <span className="tower-icon">{isKing ? '♛' : '🏹'}</span>
        </div>
        <div className="tower-body">
          <span className="tower-brick b1" />
          <span className="tower-brick b2" />
          <span className="tower-brick b3" />
          <span className="tower-shield">{isKing ? '♛' : '✦'}</span>
        </div>
        <div className="tower-base" />
      </div>
      {destroyed && <div className="tower-rubble" aria-hidden="true">🔥</div>}
      {isKing && !destroyed && !tower.active && <div className="tower-zzz" aria-hidden="true">z z</div>}
    </div>
  );
}

function Unit({ unit, yourTeam }: { unit: UnitView; yourTeam: Team }) {
  const card = CARD_MAP[unit.cardId];
  const width = Math.max(4.1, ((unit.radius * 2 * 1.9) / ARENA.W) * 100);
  const hpPct = Math.max(0, Math.min(100, (unit.hp / unit.maxHp) * 100));
  const classes = [
    'unit',
    `team-${unit.team}`,
    unit.flying ? 'flying' : 'ground',
    unit.state,
    unit.deployProgress < 1 ? 'deploying' : '',
    unit.charged ? 'charged' : '',
    unit.stunned ? 'stunned' : '',
    unit.slowed ? 'slowed' : '',
    unit.flash ? 'hit' : '',
    unit.kind === 'building' ? 'is-building' : '',
    unit.team === yourTeam ? 'mine' : 'theirs',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div
      className={classes}
      style={{
        left: `${(unit.x / ARENA.W) * 100}%`,
        top: `${(unit.y / ARENA.H) * 100}%`,
        width: `${width}%`,
        zIndex: 10 + Math.round(unit.y * 3),
        '--c1': card?.color ?? '#667799',
        '--c2': card?.accent ?? '#dbe7ff',
      } as CSSProperties}
      title={`${card?.name ?? unit.cardId} · ${unit.hp}/${unit.maxHp} HP`}
      data-testid={`unit-${unit.id}`}
      data-card-id={unit.cardId}
      data-team={unit.team}
    >
      {unit.flying && <span className="unit-shadow" aria-hidden="true" />}
      <div className="unit-token">
        <span className="unit-emoji" aria-hidden="true">{card?.emoji ?? '⚔'}</span>
        {unit.state === 'attacking' && <span className="unit-attack-ring" style={{ opacity: 0.25 + unit.attackProgress * 0.65 }} />}
        {unit.charged && <span className="unit-charge" aria-hidden="true">⚡</span>}
      </div>
      <div className="unit-hp"><i style={{ width: `${hpPct}%` }} /></div>
      {unit.deployProgress < 1 && (
        <div className="unit-deploy-ring" style={{ background: `conic-gradient(#ffe06a ${unit.deployProgress * 360}deg, rgba(0,0,0,.35) 0deg)` }} />
      )}
      {unit.stunned && <span className="unit-status" aria-hidden="true">⚡</span>}
      {unit.slowed && !unit.stunned && <span className="unit-status slow" aria-hidden="true">❄</span>}
    </div>
  );
}

export default function Arena({ battle, yourTeam, selectedCardId, onDeploy, onInvalid }: ArenaProps) {
  const arenaRef = useRef<HTMLDivElement>(null);
  const [pointer, setPointer] = useState<{ x: number; y: number; inside: boolean }>({ x: 9, y: 21, inside: false });
  const [bursts, setBursts] = useState<(FxEvent & { key: string })[]>([]);
  const burstTimers = useRef<number[]>([]);

  const selectedCard = selectedCardId ? CARD_MAP[selectedCardId] : undefined;

  useEffect(() => {
    if (!battle.fx.length) return;
    const incoming = battle.fx.map((f) => ({ ...f, key: `${f.id}-${f.kind}-${f.x.toFixed(2)}` }));
    setBursts((prev) => [...prev, ...incoming].slice(-28));
    for (const f of incoming) {
      const timer = window.setTimeout(() => {
        setBursts((prev) => prev.filter((b) => b.key !== f.key));
      }, 950);
      burstTimers.current.push(timer);
    }
  }, [battle.fx]);

  useEffect(
    () => () => {
      for (const timer of burstTimers.current) window.clearTimeout(timer);
    },
    [],
  );

  useEffect(() => {
    if (!selectedCardId) setPointer((p) => ({ ...p, inside: false }));
  }, [selectedCardId]);

  const ghost = useMemo(() => {
    if (!selectedCard || !selectedCardId) return null;
    return checkPlacement(selectedCardId, yourTeam, pointer.x, pointer.y, battle.towers);
  }, [pointer.x, pointer.y, selectedCard, selectedCardId, yourTeam, battle.towers]);

  const eventToArena = (e: MouseEvent<HTMLDivElement> | PointerEvent<HTMLDivElement>) => {
    const rect = arenaRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return null;
    return {
      x: Math.max(0, Math.min(ARENA.W, ((e.clientX - rect.left) / rect.width) * ARENA.W)),
      y: Math.max(0, Math.min(ARENA.H, ((e.clientY - rect.top) / rect.height) * ARENA.H)),
    };
  };

  const handleMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!selectedCardId || e.pointerType === 'touch') return;
    const pos = eventToArena(e);
    if (pos) setPointer({ x: pos.x, y: pos.y, inside: true });
  };

  const handleClick = (e: MouseEvent<HTMLDivElement>) => {
    if (!selectedCardId || !selectedCard) return;
    if (battle.ended) return;
    const pos = eventToArena(e);
    if (!pos) return;
    const check = checkPlacement(selectedCardId, yourTeam, pos.x, pos.y, battle.towers);
    if (!check.ok) {
      onInvalid(check.message ?? 'You cannot deploy there.');
      return;
    }
    onDeploy(pos.x, pos.y);
  };

  const ghostWidth = ghost
    ? selectedCard?.type === 'spell'
      ? selectedCard.id === 'the_log'
        ? 10
        : ((ghost.radius * 2) / ARENA.W) * 100
      : (ghost.radius * 2 * 2 / ARENA.W) * 100
    : 0;

  const laneOpen = (team: Team, lane: 'left' | 'right') => battle.towers.some((t) => t.team === team && t.slot === lane && t.hp <= 0);
  // The arena is drawn with the blue side at the bottom. Label the halves from
  // the viewer's point of view so the red player knows their half is the top one.
  const ownIsBottom = yourTeam === 0;

  return (
    <div
      ref={arenaRef}
      className={`arena ${selectedCard ? 'placing' : ''}`}
      data-testid="arena"
      onClick={handleClick}
      onPointerMove={handleMove}
      onPointerLeave={() => setPointer((p) => ({ ...p, inside: false }))}
    >
      {/* Pitch and lane decoration */}
      <div className="arena-pitch" aria-hidden="true" />
      <div className="arena-edge" aria-hidden="true" />
      <div className="lane-path left" aria-hidden="true" />
      <div className="lane-path right" aria-hidden="true" />

      {/* River & bridges */}
      <div className="river" aria-hidden="true">
        <span className="river-shine r1" />
        <span className="river-shine r2" />
        <span className="river-shine r3" />
      </div>
      {BRIDGES.map((bx, i) => (
        <div key={i} className={`bridge bridge-${i}`} style={{ left: `${(bx / ARENA.W) * 100}%` }} aria-hidden="true">
          <span className="bridge-rail top" />
          <span className="bridge-plank p1" />
          <span className="bridge-plank p2" />
          <span className="bridge-plank p3" />
          <span className="bridge-plank p4" />
          <span className="bridge-plank p5" />
          <span className="bridge-rail bottom" />
        </div>
      ))}

      {/* Deployment guide lines */}
      <div className={`deploy-line blue ${laneOpen(1, 'left') ? 'left-open' : ''} ${laneOpen(1, 'right') ? 'right-open' : ''}`} aria-hidden="true">
        <span>{ownIsBottom ? 'YOUR SIDE' : 'ENEMY SIDE'}</span>
      </div>
      <div className="deploy-line red" aria-hidden="true"><span>{ownIsBottom ? 'ENEMY SIDE' : 'YOUR SIDE'}</span></div>

      {/* Decorative arena props */}
      <span className="arena-prop trees tl" aria-hidden="true">🌳</span>
      <span className="arena-prop trees tr" aria-hidden="true">🌲</span>
      <span className="arena-prop trees bl" aria-hidden="true">🌲</span>
      <span className="arena-prop trees br" aria-hidden="true">🌳</span>
      <span className="arena-prop rock r1" aria-hidden="true" />
      <span className="arena-prop rock r2" aria-hidden="true" />
      <span className="arena-prop rock r3" aria-hidden="true" />

      {/* Zones drawn underneath units */}
      {battle.projectiles.filter((p) => p.kind === 'zone').map((p) => (
        <div
          key={p.id}
          className={`zone-fx zone-${p.cardId} team-${p.team}`}
          style={{ left: `${(p.x / ARENA.W) * 100}%`, top: `${(p.y / ARENA.H) * 100}%`, width: `${(((p.radius ?? 2) * 2) / ARENA.W) * 100}%` }}
        >
          <span>{CARD_MAP[p.cardId]?.emoji ?? '✦'}</span>
        </div>
      ))}

      {battle.towers.map((tower) => (
        <Tower key={tower.id} tower={tower} team={tower.team} />
      ))}

      {/* Ground units first, flying units above */}
      {battle.units.filter((u) => !u.flying).map((unit) => (
        <Unit key={unit.id} unit={unit} yourTeam={yourTeam} />
      ))}

      {bursts.map((fx) => (
        <div
          key={fx.key}
          className={`fx-burst fx-${fx.kind} team-${fx.team}`}
          style={{ left: `${(fx.x / ARENA.W) * 100}%`, top: `${(fx.y / ARENA.H) * 100}%` }}
          aria-hidden="true"
        >
          {fx.kind === 'explosion' && <span>💥</span>}
          {fx.kind === 'spell' && <span>✨</span>}
          {fx.kind === 'deploy' && <i />}
          {fx.kind === 'towerDown' && <span>💥</span>}
        </div>
      ))}

      {/* Projectiles */}
      {battle.projectiles.filter((p) => p.kind === 'homing').map((p) => (
        <div
          key={p.id}
          className={`projectile homing team-${p.team} ${p.cardId === 'princess_tower' || p.cardId === 'king_tower' ? 'tower-shot' : ''}`}
          style={{ left: `${(p.x / ARENA.W) * 100}%`, top: `${(p.y / ARENA.H) * 100}%`, zIndex: 80 + Math.round(p.y * 3) }}
          aria-hidden="true"
        >
          <span>{p.cardId === 'fireball' || p.cardId === 'wizard' ? '🔥' : p.cardId === 'baby_dragon' || p.cardId === 'skeleton_dragons' ? '🔥' : p.cardId === 'ice_wizard' ? '❄' : p.cardId === 'electro_wizard' ? '⚡' : p.cardId === 'bomber' || p.cardId === 'bomb_tower' ? '💣' : p.cardId === 'rocket' ? '🚀' : ''}</span>
        </div>
      ))}
      {battle.projectiles.filter((p) => p.kind === 'log').map((p) => (
        <div
          key={p.id}
          className={`projectile log team-${p.team}`}
          style={{ left: `${(p.x / ARENA.W) * 100}%`, top: `${(p.y / ARENA.H) * 100}%`, width: `${((p.radius ?? 1.2) / ARENA.W) * 100}%` }}
          aria-hidden="true"
        >
          <span>🪵</span>
        </div>
      ))}
      {battle.projectiles.filter((p) => p.kind === 'spell').map((p) => (
        <div
          key={p.id}
          className={`spell-telegraph team-${p.team} spell-${p.cardId}`}
          style={{ left: `${(p.x / ARENA.W) * 100}%`, top: `${(p.y / ARENA.H) * 100}%`, width: `${(((p.radius ?? 2) * 2) / ARENA.W) * 100}%` }}
          aria-hidden="true"
        >
          <div className="spell-fill" style={{ height: `${Math.min(100, p.progress * 100)}%` }} />
          <span className="spell-emoji">{CARD_MAP[p.cardId]?.emoji ?? '✦'}</span>
        </div>
      ))}

      {/* Flying units */}
      {battle.units.filter((u) => u.flying).map((unit) => (
        <Unit key={unit.id} unit={unit} yourTeam={yourTeam} />
      ))}

      {selectedCard && ghost && pointer.inside && (
        <div
          className={`placement-ghost ${ghost.ok ? 'ok' : 'bad'} ${selectedCard.type === 'spell' ? 'spell' : ''}`}
          style={{ left: `${(pointer.x / ARENA.W) * 100}%`, top: `${(pointer.y / ARENA.H) * 100}%`, width: `${ghostWidth}%` }}
          aria-hidden="true"
        >
          <span>{selectedCard.emoji}</span>
          {!ghost.ok && <small>✕</small>}
        </div>
      )}

      {selectedCard && (
        <div className="arena-hint">
          {selectedCard.type === 'spell'
            ? selectedCard.id === 'the_log'
              ? ownIsBottom
                ? 'Tap the bottom half to roll The Log'
                : 'Tap the top half to roll The Log'
              : 'Tap anywhere to cast'
            : ownIsBottom
              ? 'Tap the bottom half to deploy'
              : 'Tap the top half to deploy'}
        </div>
      )}
    </div>
  );
}
