import { useEffect, useState } from 'react';
import { CARD_MAP, MODE_MAP, averageElixir, type DraftPublic, type RoomPublic, type Team } from '../shared-alias';
import { CardBack, CardTile } from './CardTile';
import { Brand } from './Menu';
import { useNow } from '../lib/hooks';

interface DraftProps {
  room: RoomPublic;
  onPick: (cardId: string) => Promise<boolean> | void;
  onLeave: () => void;
}

function useDraftTimer(draft: DraftPublic) {
  const now = useNow(true, 100);
  const remaining = Math.max(0, draft.deadline - now) / 1000;
  const max = draft.kind === 'mega' ? 20 : 30;
  return { remaining, percent: Math.max(0, Math.min(100, (remaining / max) * 100)) };
}

function TimerPill({ remaining, percent }: { remaining: number; percent: number }) {
  const urgent = remaining <= 5;
  return (
    <div className={`draft-timer-pill ${urgent ? 'urgent' : ''}`} title="Time left for this pick. A random card is chosen when time runs out.">
      <span>⏱ {Math.ceil(remaining)}s</span>
      <div className="timer-track"><i style={{ width: `${percent}%` }} /></div>
    </div>
  );
}

function RoundDots({ round, total, kind }: { round: number; total: number; kind: DraftPublic['kind'] }) {
  return (
    <div className="round-dots" aria-label={`Round ${Math.min(round + 1, total)} of ${total}`}>
      {Array.from({ length: total }).map((_, i) => (
        <span key={i} className={`round-dot ${i < round ? 'done' : i === round ? 'current' : ''}`}>
          {i < round ? '✓' : i + 1}
        </span>
      ))}
      <small>{kind === 'mirror' ? 'Both decks get the same cards' : 'Every pick adds one card'}</small>
    </div>
  );
}

function MiniDeckLine({ deck, team }: { deck: string[]; team: Team }) {
  return (
    <div className={`mini-deck-line team-${team}`}>
      {Array.from({ length: 8 }).map((_, i) => {
        const id = deck[i];
        if (!id) return <span key={i} className="mini-slot empty">{i + 1}</span>;
        const card = CARD_MAP[id];
        return (
          <span key={i} className={`mini-slot filled rarity-${card?.rarity ?? 'common'}`} title={card?.name}>
            <span>{card?.emoji}</span>
            <i>{card?.cost}</i>
          </span>
        );
      })}
    </div>
  );
}

function DeckTray({
  title,
  subtitle,
  deck,
  team,
  isYou,
  testId,
}: {
  title: string;
  subtitle: string;
  deck: string[];
  team: Team;
  isYou?: boolean;
  testId?: string;
}) {
  const avg = averageElixir(deck);
  return (
    <div className={`deck-tray team-${team} ${isYou ? 'is-you' : ''}`} data-testid={testId}>
      <div className="deck-tray-head">
        <div>
          <small>{isYou ? 'YOUR DECK' : 'OPPONENT DECK'}</small>
          <strong>{title}</strong>
        </div>
        <div className="deck-tray-meta">
          <span>{deck.length}/8</span>
          {deck.length > 0 && <span className="avg-elixir">💧 {avg.toFixed(1)}</span>}
        </div>
      </div>
      <div className="deck-tray-cards">
        {Array.from({ length: 8 }).map((_, i) => {
          const id = deck[i];
          return id ? (
            <CardTile key={`${id}-${i}`} cardId={id} size="sm" className="deck-card-pop" showCost />
          ) : (
            <div key={i} className="empty-deck-slot">
              <span>{i + 1}</span>
              <small>{subtitle}</small>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function DraftTopbar({ room, modeLine, onLeave, right }: { room: RoomPublic; modeLine: string; onLeave: () => void; right?: React.ReactNode }) {
  const mode = MODE_MAP[room.mode];
  return (
    <header className="room-topbar draft-topbar">
      <Brand compact />
      <div className="draft-title">
        <span>{mode.emoji}</span>
        <div>
          <strong>{mode.name}</strong>
          <small>{modeLine}</small>
        </div>
      </div>
      {right}
      <div className="draft-top-right">
        <span className="room-chip">ROOM <b>{room.code}</b></span>
        <button type="button" className="btn-ghost topbar-leave" onClick={onLeave}>← Leave</button>
      </div>
    </header>
  );
}

function getPlayers(room: RoomPublic) {
  const myTeam = room.yourTeam;
  const other: Team = myTeam === 0 ? 1 : 0;
  return {
    myTeam,
    other,
    me: room.players[myTeam],
    opp: room.players[other],
  };
}

function TripleDraft({ room, draft, onPick, busyCard }: { room: RoomPublic; draft: DraftPublic; onPick: (id: string) => void; busyCard: string | null }) {
  const { myTeam, other, opp } = getPlayers(room);
  const round = draft.round;
  const yourOffers = draft.yourOffers?.[round] ?? [];
  const oppOffers = draft.opponentOffers?.[round] ?? [];
  const waiting = draft.youPicked;
  const ownCurrent = draft.revealedCurrent[myTeam];
  const yourDeck = [...draft.picks[myTeam], ...(ownCurrent ? [ownCurrent] : [])];
  const oppDeck = [...draft.picks[other]];
  return (
    <main className="draft-main">
      <RoundDots round={round} total={draft.totalRounds} kind="triple" />

      <section className="opp-band">
        <div className="opp-band-label">
          <span className="opp-avatar">{opp?.name.slice(0, 1).toUpperCase() ?? '?'}</span>
          <div>
            <small>OPPONENT’S OFFERS</small>
            <strong>{opp?.name ?? 'Opponent'}</strong>
            <span className={`opp-status ${draft.opponentPicked ? 'locked' : ''}`}>
              {draft.opponentPicked ? '🔒 Card locked in' : 'Thinking…'}
            </span>
          </div>
        </div>
        <div className="opp-offers">
          {oppOffers.map((id) => (
            <CardTile key={id} cardId={id} size="xs" dimmed={draft.opponentPicked} />
          ))}
          {draft.opponentPicked && !waiting && (
            <div className="hidden-pick-overlay">
              <span className="lock-bubble">🔒</span>
              <small>Hidden until you pick</small>
            </div>
          )}
        </div>
        <div className="opp-picks-inline">
          <small>LOCKED PICKS</small>
          <MiniDeckLine deck={oppDeck} team={other} />
        </div>
      </section>

      <section className={`choice-panel ${waiting ? 'waiting' : ''}`}>
        <div className="choice-heading">
          <div>
            <span className="eyebrow-small">ROUND {round + 1} OF {draft.totalRounds}</span>
            <h2>{waiting ? 'Card locked — waiting for your rival' : 'Pick one card for your deck'}</h2>
          </div>
          <span className="choice-hint">
            {waiting ? `${opp?.name ?? 'Opponent'} is still choosing. Their pick stays hidden until you both lock in.` : 'Choose carefully. Your opponent sees these same three offers.'}
          </span>
        </div>
        <div className="choice-cards" data-testid="draft-choice">
          {yourOffers.map((id) => {
            const isMine = ownCurrent === id;
            return (
              <CardTile
                key={id}
                cardId={id}
                size="lg"
                testId={`triple-offer-${id}`}
                onClick={() => onPick(id)}
                selected={isMine}
                locked={waiting}
                dimmed={waiting && !isMine}
                disabled={waiting || busyCard !== null}
                className={busyCard === id ? 'picking' : ''}
              />
            );
          })}
        </div>
        <div className="choice-status" data-testid="draft-status">
          {waiting ? (
            <><span className="spinner" /> Locked in! Waiting for {opp?.name ?? 'opponent'}…</>
          ) : draft.opponentPicked ? (
            <><span className="pulse-dot" /> Opponent has locked in. Pick before time runs out!</>
          ) : (
            <><span className="pulse-dot" /> Both players pick at the same time — picks reveal when you both lock in.</>
          )}
        </div>
      </section>

      <section className="draft-decks">
        <DeckTray title="Your collection" subtitle="pick" deck={yourDeck} team={myTeam} isYou testId="draft-deck-you" />
        <DeckTray title={`${opp?.name ?? 'Opponent'}’s collection`} subtitle="hidden" deck={oppDeck} team={other} testId="draft-deck-opp" />
      </section>
    </main>
  );
}

function MirrorDraft({ room, draft, onPick, busyCard }: { room: RoomPublic; draft: DraftPublic; onPick: (id: string) => void; busyCard: string | null }) {
  const { myTeam, other, opp } = getPlayers(room);
  const round = draft.round;
  const offers = draft.yourOffers?.[round] ?? [];
  const myTurn = Boolean(draft.yourTurn);
  const bothDeck = draft.picks[myTeam];
  return (
    <main className="draft-main mirror-main">
      <RoundDots round={round} total={draft.totalRounds} kind="mirror" />

      <section className="mirror-banner">
        <span className="mirror-icon">🪞</span>
        <div>
          <small>ROUND {round + 1} · {myTurn ? 'YOUR TURN' : `${(opp?.name ?? 'OPPONENT').toUpperCase()}’S TURN`}</small>
          <h2>{myTurn ? 'Pick one card — it goes into BOTH decks' : `${opp?.name ?? 'Opponent'} is choosing for both decks…`}</h2>
          <p>The active player picks from three shared offers. Both players receive the exact same card, so the battle is perfectly even.</p>
        </div>
        <div className={`turn-orb ${myTurn ? 'mine' : 'theirs'}`}>{myTurn ? '⚔' : '…'}</div>
      </section>

      <section className={`choice-panel mirror-choice ${!myTurn ? 'waiting' : ''}`}>
        <div className="choice-heading">
          <div>
            <span className="eyebrow-small">SHARED OFFERS</span>
            <h2>{myTurn ? 'Choose a card for the mirror deck' : 'Waiting for the opponent’s pick'}</h2>
          </div>
          <span className="choice-hint">Both decks stay identical. The turn passes after every pick.</span>
        </div>
        <div className="choice-cards" data-testid="draft-choice">
          {offers.map((id) => (
            <CardTile
              key={id}
              cardId={id}
              size="lg"
              testId={`mirror-offer-${id}`}
              onClick={() => onPick(id)}
              locked={!myTurn}
              dimmed={!myTurn}
              disabled={!myTurn || busyCard !== null}
            />
          ))}
        </div>
        <div className="choice-status" data-testid="draft-status">
          {myTurn ? <><span className="pulse-dot" /> Your turn — pick a card to add it to both decks.</> : <><span className="spinner" /> {opp?.name ?? 'Opponent'} is picking…</>}
        </div>
      </section>

      <section className="draft-decks mirror-decks">
        <DeckTray title="Your deck" subtitle="pick" deck={bothDeck} team={myTeam} isYou testId="draft-deck-you" />
        <DeckTray title={`${opp?.name ?? 'Opponent'}’s deck`} subtitle="pick" deck={bothDeck} team={other} testId="draft-deck-opp" />
      </section>
    </main>
  );
}

function MegaDeckPanel({ name, deck, team, isYou, testId }: { name: string; deck: string[]; team: Team; isYou?: boolean; testId?: string }) {
  const avg = averageElixir(deck);
  return (
    <aside className={`mega-deck team-${team} ${isYou ? 'is-you' : ''}`} data-testid={testId}>
      <div className="mega-deck-head">
        <small>{isYou ? 'YOU' : 'OPPONENT'}</small>
        <strong>{name}</strong>
        <span>{deck.length}/8 {deck.length > 0 && <em>· 💧 {avg.toFixed(1)}</em>}</span>
      </div>
      <div className="mega-deck-slots">
        {Array.from({ length: 8 }).map((_, i) => {
          const id = deck[i];
          if (!id) return <div key={i} className="mega-empty-slot"><span>{i + 1}</span></div>;
          const card = CARD_MAP[id];
          return (
            <div key={`${id}-${i}`} className={`mega-pick-slot rarity-${card?.rarity ?? 'common'}`} title={card?.name}>
              <span className="mega-pick-emoji">{card?.emoji}</span>
              <span className="mega-pick-name">{card?.name}</span>
              <span className="mega-pick-cost">{card?.cost}</span>
            </div>
          );
        })}
      </div>
    </aside>
  );
}

function MegaDraft({ room, draft, onPick, busyCard }: { room: RoomPublic; draft: DraftPublic; onPick: (id: string) => void; busyCard: string | null }) {
  const { myTeam, other, opp } = getPlayers(room);
  const pool = draft.pool ?? [];
  const myDeck = draft.picks[myTeam];
  const oppDeck = draft.picks[other];
  const myTurn = Boolean(draft.yourTurn) && busyCard === null;
  const picksMade = draft.removed?.length ?? 0;
  const lastPick = draft.poolPick?.[draft.poolPick.length - 1];
  const lastCard = lastPick ? CARD_MAP[lastPick.cardId] : undefined;
  return (
    <main className="draft-main mega-main">
      <section className={`mega-banner ${draft.yourTurn ? 'mine' : 'theirs'}`} data-testid="mega-banner">
        <div className="mega-turn-info">
          <span className="turn-orb">{draft.yourTurn ? '⚔' : '…'}</span>
          <div>
            <small>PICK {Math.min(picksMade + 1, 16)} OF 16 · SHARED POOL</small>
            <h2>{draft.yourTurn ? 'Your turn — take a card from the pool' : `${opp?.name ?? 'Opponent'} is choosing from the pool…`}</h2>
          </div>
        </div>
        <div className="mega-last-pick">
          {lastCard && lastPick ? (
            <><small>LAST PICK · {lastPick.team === myTeam ? 'YOU' : (opp?.name ?? 'OPPONENT').toUpperCase()}</small><strong>{lastCard.emoji} {lastCard.name}</strong></>
          ) : (
            <><small>HOW IT WORKS</small><strong>Pick a card. It leaves the pool for both players.</strong></>
          )}
        </div>
      </section>

      <div className="mega-layout">
        <MegaDeckPanel name="You" deck={myDeck} team={myTeam} isYou testId="draft-deck-you" />
        <section className="mega-pool-panel">
          <div className="pool-head">
            <span><b>{pool.length}</b> cards left</span>
            <div className="snake-track" aria-label="Draft pick order">
              {(draft.sequence ?? []).map((team, i) => (
                <i key={i} className={`${i < picksMade ? 'done' : i === picksMade ? 'current' : ''} team-${team}`} title={`Pick ${i + 1}: ${team === 0 ? 'Blue' : 'Red'}`} />
              ))}
            </div>
          </div>
          <div className={`mega-pool ${draft.yourTurn ? 'your-turn' : ''}`} data-testid="mega-pool">
            {pool.map((id) => (
              <CardTile
                key={id}
                cardId={id}
                size="sm"
                testId={`mega-card-${id}`}
                onClick={() => onPick(id)}
                disabled={!draft.yourTurn || busyCard !== null}
                dimmed={!draft.yourTurn}
                className={busyCard === id ? 'picking' : ''}
              />
            ))}
          </div>
        </section>
        <MegaDeckPanel name={opp?.name ?? 'Opponent'} deck={oppDeck} team={other} testId="draft-deck-opp" />
      </div>
    </main>
  );
}

export default function Draft({ room, onPick, onLeave }: DraftProps) {
  const draft = room.draft;
  const { remaining, percent } = useDraftTimer(draft ?? { deadline: Date.now(), kind: 'triple' } as DraftPublic);
  const [busyCard, setBusyCard] = useState<string | null>(null);
  const { myTeam, opp } = getPlayers(room);

  useEffect(() => {
    setBusyCard(null);
  }, [draft?.round, draft?.turnTeam, draft?.youPicked, myTeam]);

  if (!draft) return null;

  const handlePick = async (cardId: string) => {
    if (busyCard) return;
    setBusyCard(cardId);
    await onPick(cardId);
    setBusyCard(null);
  };

  const mode = MODE_MAP[room.mode];
  const line =
    draft.kind === 'triple'
      ? `Triple Draft · Round ${draft.round + 1} of ${draft.totalRounds}`
      : draft.kind === 'mirror'
        ? `Mirror Draft · Round ${draft.round + 1} of ${draft.totalRounds}`
        : 'Mega Draft · Shared 36-card pool';

  const opponentOffline = opp && !opp.connected;
  const myOffersCount = draft.kind === 'mega' ? (draft.pool?.length ?? 0) : (draft.yourOffers?.[draft.round]?.length ?? 0);

  return (
    <div className={`draft-screen draft-${draft.kind} mode-${room.mode}`} data-testid="draft-screen">
      <div className="draft-bg" aria-hidden="true" />
      <DraftTopbar
        room={room}
        modeLine={line}
        onLeave={onLeave}
        right={<TimerPill remaining={remaining} percent={percent} />}
      />
      {opponentOffline && (
        <div className="draft-offline-banner">⚠ {opp?.name ?? 'Opponent'} disconnected — waiting for them to reconnect. Their seat is held for a short time; the pick timer keeps running.</div>
      )}
      {draft.kind === 'triple' && (
        <TripleDraft room={room} draft={draft} onPick={handlePick} busyCard={busyCard} />
      )}
      {draft.kind === 'mirror' && (
        <MirrorDraft room={room} draft={draft} onPick={handlePick} busyCard={busyCard} />
      )}
      {draft.kind === 'mega' && (
        <MegaDraft room={room} draft={draft} onPick={handlePick} busyCard={busyCard} />
      )}
      <span className="sr-only" data-testid="draft-meta" data-kind={draft.kind} data-mode={mode.id} data-round={draft.round} data-offers={myOffersCount}>
        {line}
      </span>
    </div>
  );
}
