import type { CSSProperties } from 'react';
import { MODE_MAP, MODES, type GameModeId, type PlayerPublic, type RoomPublic } from '../shared-alias';
import { Brand } from './Menu';

interface LobbyProps {
  room: RoomPublic;
  onSetMode: (mode: GameModeId) => void;
  onReady: (ready: boolean) => void;
  onLeave: () => void;
  onCopy: (text: string, label: string) => void;
  inviteLink: string;
}

function PlayerCard({
  player,
  side,
  isYou,
  isHost,
}: {
  player: PlayerPublic | null;
  side: 'blue' | 'red';
  isYou: boolean;
  isHost: boolean;
}) {
  if (!player) {
    return (
      <div className={`lobby-player empty ${side}`}>
        <div className="player-avatar ghost">?</div>
        <div className="player-info">
          <span className="player-role">{side === 'blue' ? 'BLUE KINGDOM' : 'RED KINGDOM'}</span>
          <strong>Waiting for a rival…</strong>
          <small>Share the room code or invite link to fill this seat.</small>
        </div>
        <span className="waiting-dots"><i /><i /><i /></span>
      </div>
    );
  }
  return (
    <div className={`lobby-player ${side} ${player.connected ? '' : 'offline'}`}>
      <div className="player-avatar">
        <span>{player.name.slice(0, 1).toUpperCase()}</span>
        <i className={`presence ${player.connected ? 'on' : 'off'}`} />
      </div>
      <div className="player-info">
        <span className="player-role">{side === 'blue' ? 'BLUE KINGDOM' : 'RED KINGDOM'}</span>
        <strong>
          {player.name}
          {isYou && <em className="tag you">YOU</em>}
          {isHost && <em className="tag host">♛ HOST</em>}
        </strong>
        <small>{player.connected ? (player.ready ? 'Locked in and ready!' : 'Choosing loadout…') : 'Reconnecting…'}</small>
      </div>
      <div className={`ready-pill ${player.ready ? 'is-ready' : ''}`}>
        {player.ready ? '✓ READY' : player.connected ? 'NOT READY' : 'OFFLINE'}
      </div>
    </div>
  );
}

export default function Lobby({ room, onSetMode, onReady, onLeave, onCopy, inviteLink }: LobbyProps) {
  const myTeam = room.yourTeam;
  const me = room.players[myTeam];
  const opponent = room.players[myTeam === 0 ? 1 : 0];
  const isHost = room.hostTeam === myTeam;
  const mode = MODE_MAP[room.mode];
  const canReady = Boolean(opponent?.connected && me?.connected);
  const bothReady = Boolean(room.players[0]?.ready && room.players[1]?.ready);
  const canChangeMode = isHost;

  return (
    <div className="lobby-screen">
      <div className="lobby-bg" aria-hidden="true" />
      <header className="room-topbar">
        <Brand compact />
        <div className="room-share">
          <div className="room-code-block">
            <span>ROOM CODE</span>
            <strong data-testid="room-code">{room.code}</strong>
            <button type="button" className="mini-btn" onClick={() => onCopy(room.code, 'Room code copied!')} title="Copy room code">
              Copy Code
            </button>
          </div>
          <button type="button" className="btn btn-blue btn-sm" onClick={() => onCopy(inviteLink, 'Invite link copied!')}>
            🔗 Copy Invite Link
          </button>
        </div>
        <button type="button" className="btn-ghost topbar-leave" onClick={onLeave}>
          ← Leave Room
        </button>
      </header>

      <main className="lobby-main">
        <section className="lobby-hero">
          <span className="lobby-eyebrow">PRIVATE MATCH · NO RANKED POINTS · ALL CARDS UNLOCKED</span>
          <h1>READY THE ARENA</h1>
          <p>Pick a mode together, ready up, and the draft begins. Share the code — your friend joins in seconds.</p>
        </section>

        <section className="seats-row" aria-label="Players">
          <PlayerCard player={me} side={myTeam === 0 ? 'blue' : 'red'} isYou isHost={room.hostTeam === myTeam} />
          <div className="vs-badge" aria-hidden="true">
            <span>VS</span>
          </div>
          <PlayerCard
            player={opponent}
            side={(myTeam === 0 ? 1 : 0) === 0 ? 'blue' : 'red'}
            isYou={false}
            isHost={room.hostTeam !== myTeam}
          />
        </section>

        {!opponent && (
          <section className="invite-callout">
            <div className="invite-callout-icon">🔗</div>
            <div>
              <strong>Invite a friend to room {room.code}</strong>
              <small>Send them the link below. The room stays open while you wait.</small>
              <div className="invite-link-row">
                <code>{inviteLink}</code>
                <button type="button" className="mini-btn" onClick={() => onCopy(inviteLink, 'Invite link copied!')}>
                  Copy
                </button>
              </div>
            </div>
          </section>
        )}

        <section className="mode-picker">
          <div className="mode-picker-head">
            <div>
              <span className="eyebrow-small">STEP 1</span>
              <h2>Choose a game mode</h2>
            </div>
            <span className={`host-hint ${isHost ? 'host' : ''}`}>
              {isHost ? '♛ You are the host — click a mode to select it.' : '🔒 Only the room host can change the mode.'}
            </span>
          </div>
          <div className="lobby-modes" role="listbox" aria-label="Game modes">
            {MODES.map((m) => {
              const active = room.mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  role="option"
                  aria-selected={active}
                  className={`lobby-mode ${active ? 'active' : ''} ${!canChangeMode ? 'locked' : ''}`}
                  style={{ '--mode-accent': m.accent } as CSSProperties}
                  onClick={() => canChangeMode && onSetMode(m.id)}
                  disabled={!canChangeMode || active}
                  data-testid={`mode-${m.id}`}
                >
                  <span className="lobby-mode-emoji">{m.emoji}</span>
                  <span className="lobby-mode-text">
                    <strong>{m.shortName}</strong>
                    <small>{m.format}</small>
                  </span>
                  {active && <span className="mode-check">✓</span>}
                </button>
              );
            })}
          </div>

          <div className="selected-mode-panel" style={{ '--mode-accent': mode.accent } as CSSProperties}>
            <div className="selected-mode-icon">{mode.emoji}</div>
            <div className="selected-mode-copy">
              <span className="selected-mode-badge">{mode.badge}</span>
              <h3>{mode.name}</h3>
              <p>{mode.description}</p>
            </div>
            <div className="selected-mode-meta">
              <div><small>FORMAT</small><strong>{mode.format}</strong></div>
              <div><small>PLAYERS</small><strong>{mode.players}</strong></div>
              <div><small>RULES</small><strong>Level 11 · Standard towers</strong></div>
            </div>
          </div>
        </section>

        <section className="lobby-cta">
          <div className="lobby-cta-status">
            {!opponent && 'Waiting for a friend to join…'}
            {opponent && !opponent.connected && `${opponent.name} disconnected — waiting for reconnect…`}
            {opponent?.connected && !me?.ready && 'Pick your mode, then ready up.'}
            {opponent?.connected && me?.ready && !opponent.ready && `You’re ready! Waiting for ${opponent.name}…`}
            {opponent?.connected && me?.ready && opponent.ready && bothReady && 'Both players ready — starting…'}
            {opponent?.connected && !me?.ready && opponent.ready && `${opponent.name} is ready. Your move!`}
          </div>
          <button
            type="button"
            className={`btn btn-xl ${me?.ready ? 'btn-muted' : 'btn-gold'}`}
            onClick={() => onReady(!me?.ready)}
            disabled={!canReady || (bothReady && Boolean(me?.ready))}
            data-testid="ready-button"
          >
            {!opponent ? 'Waiting for Opponent…' : me?.ready ? (bothReady ? 'Starting Battle…' : 'Cancel Ready') : 'Ready Up ⚔'}
          </button>
        </section>
      </main>
    </div>
  );
}
