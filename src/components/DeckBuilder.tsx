import { useMemo, useState } from 'react';
import { CARD_MAP, DECK_SIZE, LIBRARY, MODE_MAP, averageElixir, type CardType, type RoomPublic } from '../shared-alias';
import { CardTile } from './CardTile';
import { Brand } from './Menu';

interface DeckBuilderProps {
  room: RoomPublic;
  onSubmitDeck: (deck: string[]) => Promise<boolean>;
  onLeave: () => void;
}

type Filter = 'all' | CardType;

const FILTERS: { id: Filter; label: string; icon: string }[] = [
  { id: 'all', label: 'All Cards', icon: '🃏' },
  { id: 'troop', label: 'Troops', icon: '⚔️' },
  { id: 'building', label: 'Buildings', icon: '🏰' },
  { id: 'spell', label: 'Spells', icon: '✨' },
];

export default function DeckBuilder({ room, onSubmitDeck, onLeave }: DeckBuilderProps) {
  const myTeam = room.yourTeam;
  const other = myTeam === 0 ? 1 : 0;
  const me = room.players[myTeam];
  const opp = room.players[other];
  const confirmed = Boolean(me?.confirmed);
  const [selected, setSelected] = useState<string[]>([]);
  const [filter, setFilter] = useState<Filter>('all');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const cards = useMemo(() => (filter === 'all' ? LIBRARY : LIBRARY.filter((c) => c.type === filter)), [filter]);
  const avg = averageElixir(selected);
  const mode = MODE_MAP[room.mode];

  const toggle = (id: string) => {
    if (confirmed || submitting) return;
    setError('');
    if (selected.includes(id)) {
      setSelected(selected.filter((c) => c !== id));
      return;
    }
    if (selected.length >= DECK_SIZE) {
      setError('Your deck is full (8 cards). Remove a card before adding another.');
      return;
    }
    setSelected([...selected, id]);
  };

  const confirm = async () => {
    if (confirmed || submitting) return;
    if (selected.length !== DECK_SIZE) {
      setError(`Choose ${DECK_SIZE - selected.length} more card${DECK_SIZE - selected.length === 1 ? '' : 's'} to complete your deck.`);
      return;
    }
    setSubmitting(true);
    setError('');
    const ok = await onSubmitDeck(selected);
    setSubmitting(false);
    if (!ok) setError('The server rejected that deck. Check for duplicate cards and try again.');
  };

  return (
    <div className="deckbuild-screen">
      <div className="deckbuild-bg" aria-hidden="true" />
      <header className="room-topbar deckbuild-top">
        <Brand compact />
        <div className="draft-title">
          <span>{mode.emoji}</span>
          <div>
            <strong>{mode.name}</strong>
            <small>Build an 8-card deck · all cards unlocked</small>
          </div>
        </div>
        <div className="opp-build-status">
          <span className={`status-dot ${opp?.connected ? 'on' : 'off'}`} />
          {opp ? (
            opp.confirmed ? (
              <span><b>{opp.name}</b> locked in ✓</span>
            ) : (
              <span><b>{opp.name}</b> is building a deck…</span>
            )
          ) : (
            <span>Waiting for opponent…</span>
          )}
        </div>
        <div className="draft-top-right">
          <span className="room-chip">ROOM <b>{room.code}</b></span>
          <button type="button" className="btn-ghost topbar-leave" onClick={onLeave}>← Leave</button>
        </div>
      </header>

      <main className="deckbuild-main">
        <section className="deckbuild-hero">
          <div>
            <span className="eyebrow-small">CLASSIC 1v1 · STEP 1 OF 2</span>
            <h1>BUILD YOUR BATTLE DECK</h1>
            <p>Pick any 8 different cards from the full library. Both players confirm, then the battle starts instantly.</p>
          </div>
          <div className="deckbuild-legend">
            <span><i className="legend-dot common" /> Common</span>
            <span><i className="legend-dot rare" /> Rare</span>
            <span><i className="legend-dot epic" /> Epic</span>
            <span><i className="legend-dot legendary" /> Legendary</span>
          </div>
        </section>

        {confirmed && (
          <div className="deckbuild-banner confirmed">
            <span className="spinner" />
            <div>
              <strong>Deck confirmed! Waiting for {opp?.name ?? 'your opponent'}…</strong>
              <small>The battle begins automatically as soon as both decks are locked in.</small>
            </div>
          </div>
        )}
        {!confirmed && opp?.confirmed && (
          <div className="deckbuild-banner rival-ready">
            <span>⚔</span>
            <div>
              <strong>{opp.name} is ready and waiting.</strong>
              <small>Lock in your 8 cards to start the battle.</small>
            </div>
          </div>
        )}
        {opp && !opp.connected && (
          <div className="deckbuild-banner warning">
            <span>⚠</span>
            <div>
              <strong>{opp.name} disconnected.</strong>
              <small>They can reconnect while the room is open.</small>
            </div>
          </div>
        )}

        <div className="filter-row" role="tablist" aria-label="Filter cards">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={filter === f.id}
              className={`filter-chip ${filter === f.id ? 'active' : ''}`}
              onClick={() => setFilter(f.id)}
            >
              <span>{f.icon}</span> {f.label}
              <em>{f.id === 'all' ? LIBRARY.length : LIBRARY.filter((c) => c.type === f.id).length}</em>
            </button>
          ))}
        </div>

        <section className={`library-grid ${confirmed ? 'locked' : ''}`} aria-label="Card library">
          {cards.map((card) => (
            <CardTile
              key={card.id}
              cardId={card.id}
              size="md"
              testId={`library-${card.id}`}
              onClick={() => toggle(card.id)}
              selected={selected.includes(card.id)}
              disabled={confirmed || submitting}
              dimmed={confirmed && !selected.includes(card.id)}
            />
          ))}
        </section>
        {error && <p className="deckbuild-error" role="alert">{error}</p>}
      </main>

      <div className="deck-dock">
        <div className="deck-dock-inner">
          <div className="dock-title">
            <small>YOUR DECK</small>
            <strong>{selected.length} / {DECK_SIZE}</strong>
            <span className="avg-elixir">{selected.length ? `💧 ${avg.toFixed(1)} avg` : 'Add 8 cards'}</span>
          </div>
          <div className="dock-slots" data-testid="deck-dock">
            {Array.from({ length: DECK_SIZE }).map((_, i) => {
              const id = selected[i];
              if (!id) return <div key={i} className="dock-slot empty"><span>{i + 1}</span></div>;
              const card = CARD_MAP[id];
              return (
                <button
                  key={id}
                  type="button"
                  className={`dock-slot filled rarity-${card.rarity}`}
                  onClick={() => toggle(id)}
                  disabled={confirmed || submitting}
                  title={confirmed ? card.name : `Remove ${card.name}`}
                  data-testid={`deck-slot-${id}`}
                >
                  <span className="dock-emoji">{card.emoji}</span>
                  <span className="dock-name">{card.name}</span>
                  <span className="dock-cost">{card.cost}</span>
                  {!confirmed && <span className="dock-remove" aria-hidden="true">×</span>}
                </button>
              );
            })}
          </div>
          <div className="dock-actions">
            <button
              type="button"
              className="btn btn-dark btn-sm"
              onClick={() => {
                setSelected([]);
                setError('');
              }}
              disabled={confirmed || submitting || selected.length === 0}
            >
              Clear
            </button>
            <button
              type="button"
              className="btn btn-gold btn-confirm"
              onClick={confirm}
              disabled={confirmed || submitting || selected.length !== DECK_SIZE}
              data-testid="confirm-deck"
            >
              {confirmed ? 'Deck Locked ✓' : submitting ? 'Locking…' : selected.length === DECK_SIZE ? 'Confirm Deck ⚔' : `${DECK_SIZE - selected.length} More Needed`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
