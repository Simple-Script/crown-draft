import { useEffect, useRef, useState } from 'react';
import { CARD_MAP, MODE_MAP, type BattleSnapshot, type FxEvent, type RoomPublic, type Team } from '../shared-alias';
import { CardTile } from './CardTile';
import Arena from './Arena';
import { formatClock } from '../lib/hooks';

interface BattleProps {
  room: RoomPublic;
  battle: BattleSnapshot;
  onPlay: (handIndex: number, x: number, y: number) => Promise<boolean>;
  onRematch: () => Promise<boolean>;
  onLeave: () => void;
  onNotice: (message: string, tone?: 'info' | 'error' | 'success') => void;
}

function CrownRow({ count, team, testId }: { count: number; team: Team; testId?: string }) {
  return (
    <div className={`crown-row team-${team}`} data-testid={testId} data-crowns={count} aria-label={`${count} crown${count === 1 ? '' : 's'}`}>
      {[0, 1, 2].map((i) => (
        <span key={i} className={`crown-slot ${i < count ? 'filled' : ''}`}>♛</span>
      ))}
    </div>
  );
}

function Announcement({ text, tone, nonce }: { text: string; tone: 'good' | 'bad' | 'neutral'; nonce: number }) {
  return (
    <div key={nonce} className={`battle-announce ${tone}`} role="status">
      {text}
    </div>
  );
}

export default function Battle({ room, battle, onPlay, onRematch, onLeave, onNotice }: BattleProps) {
  const myTeam = room.yourTeam;
  const other: Team = myTeam === 0 ? 1 : 0;
  const me = room.players[myTeam];
  const opp = room.players[other];
  const mode = MODE_MAP[room.mode];
  const hand = battle.hand[myTeam];
  const nextId = battle.nextCard[myTeam];
  const elixir = battle.elixir[myTeam];
  const myCrowns = battle.crowns[myTeam];
  const oppCrowns = battle.crowns[other];
  const ended = battle.ended;
  const result = room.phase === 'result' ? room.result : undefined;

  const [selected, setSelected] = useState<number | null>(null);
  const [announce, setAnnounce] = useState<{ text: string; tone: 'good' | 'bad' | 'neutral'; nonce: number } | null>(null);
  const [rematchBusy, setRematchBusy] = useState(false);
  const deployBusy = useRef(false);
  const announceTimer = useRef<number | null>(null);
  const announceNonce = useRef(0);

  const showAnnouncement = (text: string, tone: 'good' | 'bad' | 'neutral') => {
    announceNonce.current += 1;
    setAnnounce({ text, tone, nonce: announceNonce.current });
    if (announceTimer.current) window.clearTimeout(announceTimer.current);
    announceTimer.current = window.setTimeout(() => setAnnounce(null), 1900);
  };

  useEffect(
    () => () => {
      if (announceTimer.current) window.clearTimeout(announceTimer.current);
    },
    [],
  );

  // Tower and King Tower announcements.
  useEffect(() => {
    if (!battle.fx.length) return;
    for (const fx of battle.fx as FxEvent[]) {
      if (fx.kind === 'towerDown') {
        const mine = fx.team === myTeam;
        const isKing = fx.cardId === 'king';
        if (isKing) showAnnouncement(mine ? '👑 ENEMY KING DOWN — VICTORY!' : '💀 YOUR KING TOWER FELL!', mine ? 'good' : 'bad');
        else showAnnouncement(mine ? '💥 Enemy Princess Tower destroyed!' : '💥 Your Princess Tower was destroyed!', mine ? 'good' : 'bad');
      } else if (fx.kind === 'kingActivate') {
        showAnnouncement(fx.team === myTeam ? '👑 Your King Tower is awake!' : '👑 Enemy King Tower activated!', 'neutral');
      }
    }
  }, [battle.fx, myTeam]);

  useEffect(() => {
    if (ended) setSelected(null);
  }, [ended]);

  useEffect(() => {
    setSelected(null);
  }, [myTeam]);

  const affordable = (index: number) => {
    const card = CARD_MAP[hand[index]];
    return Boolean(card && Math.floor(elixir + 1e-9) >= card.cost);
  };

  const chooseCard = (index: number) => {
    if (ended) return;
    const card = CARD_MAP[hand[index]];
    if (!card) return;
    if (Math.floor(elixir + 1e-9) < card.cost) {
      onNotice(`Not enough elixir for ${card.name} — you need ${card.cost} and have ${Math.floor(elixir)}.`, 'error');
      return;
    }
    setSelected((prev) => (prev === index ? null : index));
  };

  // Desktop convenience: 1-4 select a card, Esc deselects.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      if (e.key === 'Escape') {
        setSelected(null);
        return;
      }
      if (['1', '2', '3', '4'].includes(e.key) && !ended && !result) {
        chooseCard(Number(e.key) - 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const deploy = async (x: number, y: number) => {
    if (selected === null || deployBusy.current || ended) return;
    const index = selected;
    deployBusy.current = true;
    try {
      const ok = await onPlay(index, x, y);
      if (ok) setSelected(null);
    } finally {
      deployBusy.current = false;
    }
  };

  const rematch = async () => {
    if (rematchBusy) return;
    setRematchBusy(true);
    await onRematch();
    setRematchBusy(false);
  };

  const selectedCardId = selected !== null && !ended ? hand[selected] ?? null : null;
  const myVote = Boolean(room.rematchVotes?.[myTeam]);
  const oppVote = Boolean(room.rematchVotes?.[other]);
  const oppOffline = Boolean(opp && !opp.connected);
  const doubleElixir = battle.elixirRate > 0.5;

  return (
    <div className="battle-screen" data-testid="battle-screen" data-phase={room.phase}>
      <div className="battle-bg" aria-hidden="true" />

      <header className="battle-hud">
        <div className={`hud-player opp team-${other}`}>
          <div className="hud-avatar">{opp?.name.slice(0, 1).toUpperCase() ?? '?'}</div>
          <div className="hud-name">
            <small>OPPONENT</small>
            <strong>{opp?.name ?? 'Opponent'}</strong>
          </div>
          <CrownRow count={oppCrowns} team={other} testId="opp-crowns" />
        </div>

        <div className="hud-center">
          <div className={`battle-timer ${battle.overtime ? 'overtime' : ''} ${battle.timeLeft <= 10 && !battle.overtime ? 'closing' : ''}`} data-testid="timer">
            <small>{battle.overtime ? 'OVERTIME' : 'TIME LEFT'}</small>
            <strong>{formatClock(battle.timeLeft)}</strong>
          </div>
          <div className="hud-mode">
            <span>{mode.emoji} {mode.shortName}</span>
            {battle.suddenDeath && <em className="hud-rule sudden">FIRST TOWER WINS</em>}
            {doubleElixir && <em className="hud-rule double">⚡ 2× ELIXIR</em>}
          </div>
        </div>

        <div className={`hud-player you team-${myTeam}`}>
          <CrownRow count={myCrowns} team={myTeam} testId="your-crowns" />
          <div className="hud-name">
            <small>YOU</small>
            <strong>{me?.name ?? 'You'}</strong>
          </div>
          <div className="hud-avatar">{me?.name.slice(0, 1).toUpperCase() ?? 'Y'}</div>
        </div>
      </header>

      <div className="battle-body">
        <div className="arena-wrap">
          <Arena
            battle={battle}
            yourTeam={myTeam}
            selectedCardId={selectedCardId}
            onDeploy={deploy}
            onInvalid={(message) => onNotice(message, 'error')}
          />
        </div>

        <aside className="battle-panel" aria-label="Your cards">
          <div className="panel-mode">
            <span className="panel-mode-icon">{mode.emoji}</span>
            <div>
              <strong>{mode.name}</strong>
              <small>{battle.suddenDeath ? 'First tower destroyed wins instantly.' : battle.overtime ? 'Overtime: first tower destroyed wins.' : 'Destroy more towers before time runs out.'}</small>
            </div>
          </div>

          <div className="panel-section-label">
            <span>YOUR HAND</span>
            <small>Click a card, then deploy it in the arena. Keys 1–4 work too.</small>
          </div>

          <div className="hand-row" data-testid="hand">
            {hand.map((id, index) => {
              const card = CARD_MAP[id];
              const canAfford = affordable(index);
              const isSelected = selected === index && !ended;
              return (
                <CardTile
                  key={`${index}-${id}`}
                  cardId={id}
                  size="md"
                  testId={`hand-card-${index}`}
                  onClick={() => chooseCard(index)}
                  selected={isSelected}
                  disabled={ended}
                  dimmed={!canAfford}
                  className={`hand-card ${!canAfford ? 'unaffordable' : ''} ${isSelected ? 'lifted' : ''}`}
                />
              );
            })}
          </div>

          <div className="elixir-panel" data-testid="elixir-panel" data-elixir={elixir.toFixed(2)}>
            <div className={`elixir-drop ${doubleElixir ? 'double' : ''}`}>
              <span>{Math.floor(elixir)}</span>
            </div>
            <div className="elixir-main">
              <div className="elixir-label">
                <span>ELIXIR</span>
                <small>{doubleElixir ? '⚡ 2× GENERATION' : 'GENERATES OVER TIME'}</small>
              </div>
              <div className="elixir-track" role="meter" aria-valuemin={0} aria-valuemax={10} aria-valuenow={Math.floor(elixir)} aria-label="Elixir">
                <div className="elixir-fill" style={{ width: `${Math.min(100, (elixir / 10) * 100)}%` }} />
                <div className="elixir-segments" />
              </div>
            </div>
            <div className="next-card" title={`Next card: ${CARD_MAP[nextId]?.name ?? ''}`}>
              <small>NEXT</small>
              {nextId && (
                <span className="next-card-face" style={{ ['--c1' as string]: CARD_MAP[nextId]?.color, ['--c2' as string]: CARD_MAP[nextId]?.accent } as React.CSSProperties}>
                  <span>{CARD_MAP[nextId]?.emoji}</span>
                  <i>{CARD_MAP[nextId]?.cost}</i>
                </span>
              )}
            </div>
          </div>

          <div className="panel-hint">
            {selectedCardId ? (
              <><span className="hint-icon">👆</span> <b>{CARD_MAP[selectedCardId]?.name}</b> selected — tap or click the arena to {CARD_MAP[selectedCardId]?.type === 'spell' ? 'cast it' : 'deploy'}. <kbd>Esc</kbd> cancels.</>
            ) : battle.suddenDeath ? (
              <><span className="hint-icon">💀</span> Sudden Death: the first tower destroyed wins the battle.</>
            ) : (
              <><span className="hint-icon">💡</span> {battle.overtime ? 'Overtime: destroy a tower to win instantly.' : 'Tip: defend first, then counter-push when you have elixir advantage.'}</>
            )}
          </div>

          <div className="panel-footer">
            <span className={`live-dot ${oppOffline ? 'warn' : ''}`} />
            {oppOffline ? `${opp?.name ?? 'Opponent'} disconnected — match paused` : 'Live · server-synchronized'}
          </div>
        </aside>
      </div>

      {!result && oppOffline && (
        <div className="battle-pause-banner" role="status">
          <span className="spinner" />
          <div>
            <strong>{opp?.name ?? 'Opponent'} disconnected</strong>
            <small>Match paused. They have a short window to reconnect before the battle is forfeited.</small>
          </div>
        </div>
      )}

      {announce && <Announcement text={announce.text} tone={announce.tone} nonce={announce.nonce} />}

      {result && (
        <div className={`result-overlay ${result.winner === myTeam ? 'win' : result.winner === 'draw' ? 'draw' : 'lose'}`} data-testid="result-overlay" role="dialog" aria-modal="true" aria-label="Battle result">
          <div className="result-confetti" aria-hidden="true">
            {Array.from({ length: 18 }).map((_, i) => <i key={i} style={{ ['--i' as string]: i } as React.CSSProperties} />)}
          </div>
          <div className="result-card">
            <div className="result-banner">
              <span className="result-eyebrow">{result.winner === myTeam ? 'THE CROWD GOES WILD' : result.winner === 'draw' ? 'NOBODY BLINKED' : 'SO CLOSE, CHALLENGER'}</span>
              <h1>{result.winner === myTeam ? 'VICTORY!' : result.winner === 'draw' ? 'DRAW!' : 'DEFEAT'}</h1>
              <p>{result.reason}</p>
            </div>

            <div className="result-crowns">
              <div className={`result-side team-${other} ${result.winner === other ? 'winner' : ''}`}>
                <span className="result-avatar">{opp?.name.slice(0, 1).toUpperCase() ?? '?'}</span>
                <strong>{opp?.name ?? 'Opponent'}</strong>
                <CrownRow count={result.crowns[other]} team={other} />
              </div>
              <div className="result-vs">VS</div>
              <div className={`result-side team-${myTeam} ${result.winner === myTeam ? 'winner' : ''}`}>
                <span className="result-avatar">{me?.name.slice(0, 1).toUpperCase() ?? 'Y'}</span>
                <strong>{me?.name ?? 'You'}</strong>
                <CrownRow count={result.crowns[myTeam]} team={myTeam} />
              </div>
            </div>

            {(room.players[0]?.deck || room.players[1]?.deck) && (
              <div className="result-decks">
                {[0, 1].map((t) => {
                  const team = t as Team;
                  const player = room.players[team];
                  const deck = player?.deck ?? [];
                  if (!player || !deck.length) return null;
                  return (
                    <div key={team} className={`result-deck team-${team}`}>
                      <small>{team === myTeam ? 'YOUR DECK' : `${player.name.toUpperCase()}’S DECK`}</small>
                      <div className="result-deck-cards">
                        {deck.map((id) => <CardTile key={id} cardId={id} size="xs" />)}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="result-actions">
              <button
                type="button"
                className="btn btn-gold btn-xl"
                onClick={rematch}
                disabled={myVote || rematchBusy || oppOffline || !opp}
                data-testid="rematch-button"
              >
                {!opp || oppOffline ? 'Opponent Left' : myVote ? (oppVote ? 'Starting Rematch…' : 'Waiting for Opponent…') : oppVote ? 'Accept Rematch ⚔' : 'Rematch ⚔'}
              </button>
              <button type="button" className="btn btn-blue btn-xl" onClick={onLeave} data-testid="leave-battle">
                New Room →
              </button>
            </div>
            <p className="result-footnote">
              {myVote && !oppVote && !oppOffline ? `${opp?.name ?? 'Opponent'} has been invited to rematch.` : 'A rematch returns both players to the lobby with the same mode.'}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
