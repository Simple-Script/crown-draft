import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { MODES } from '../shared-alias';
import { CardTile } from './CardTile';

interface MenuProps {
  connected: boolean;
  inviteCode: string | null;
  busy: boolean;
  initialName: string;
  onCreate: (name: string) => void;
  onJoin: (code: string, name: string) => void;
  onDismissInvite: () => void;
}

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`brand ${compact ? 'compact' : ''}`} aria-label="Crown Draft">
      <span className="brand-crown" aria-hidden="true">♛</span>
      <span className="brand-text">
        <strong>CROWN</strong>
        <em>DRAFT</em>
      </span>
    </div>
  );
}

export default function Menu({ connected, inviteCode, busy, initialName, onCreate, onJoin, onDismissInvite }: MenuProps) {
  const [name, setName] = useState(initialName);
  const [joinOpen, setJoinOpen] = useState(Boolean(inviteCode));
  const [code, setCode] = useState(inviteCode ?? '');
  const [formError, setFormError] = useState('');
  const nameRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (inviteCode) {
      setJoinOpen(true);
      setCode(inviteCode);
      setFormError('');
      window.setTimeout(() => {
        if (!name.trim()) nameRef.current?.focus();
        else codeRef.current?.focus();
      }, 120);
    }
  }, [inviteCode]);

  const cleanName = () => name.trim().slice(0, 18) || 'Challenger';
  const cleanCode = () => code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');

  const handleCreate = () => {
    if (busy) return;
    if (!connected) {
      setFormError('Connecting to the game server…');
      return;
    }
    setFormError('');
    onCreate(cleanName());
  };

  const handleJoin = () => {
    if (busy) return;
    if (!connected) {
      setFormError('Connecting to the game server…');
      return;
    }
    const c = cleanCode();
    if (c.length < 4) {
      setFormError('Enter the 5-character room code.');
      codeRef.current?.focus();
      return;
    }
    setFormError('');
    onJoin(c, cleanName());
  };

  const closeJoin = () => {
    setJoinOpen(false);
    setFormError('');
    if (inviteCode) {
      onDismissInvite();
      setCode('');
    }
  };

  return (
    <div className="menu-screen">
      <div className="menu-sky" aria-hidden="true">
        <span className="cloud cloud-a" />
        <span className="cloud cloud-b" />
        <span className="cloud cloud-c" />
        <span className="light-beam beam-a" />
        <span className="light-beam beam-b" />
      </div>
      <div className="menu-ground" aria-hidden="true">
        <div className="menu-river" />
      </div>

      <header className="menu-top">
        <Brand />
        <div className="top-right">
          <span className={`conn-pill ${connected ? 'online' : 'offline'}`}>
            <i />
            {connected ? 'Server online' : 'Connecting…'}
          </span>
        </div>
      </header>

      <main className="menu-main">
        <section className="hero">
          <div className="hero-eyebrow">
            <span className="spark" /> PRIVATE DRAFT BATTLES <span className="spark" />
          </div>
          <h1 className="hero-title">
            <span className="title-top">CLASH FOR THE</span>
            <span className="title-crowns">CROWN</span>
          </h1>
          <p className="hero-copy">
            Draft your deck. Outplay your friend. Every card unlocked, every match private.
            No accounts, no grinding — just pure Clash Royale battles.
          </p>

          <div className="name-field">
            <label htmlFor="battle-name">Your battle name</label>
            <div className="input-wrap">
              <span className="input-icon" aria-hidden="true">⚔</span>
              <input
                id="battle-name"
                ref={nameRef}
                value={name}
                onChange={(e) => setName(e.target.value.slice(0, 18))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    if (joinOpen) handleJoin();
                    else handleCreate();
                  }
                }}
                placeholder="Enter a name"
                maxLength={18}
                autoComplete="off"
                spellCheck={false}
              />
            </div>
          </div>

          <div className="hero-actions">
            <button type="button" className="btn btn-gold btn-hero" onClick={handleCreate} disabled={busy}>
              <span className="btn-icon">♛</span>
              <span>
                <strong>Create Private Room</strong>
                <small>Get a code. Send it. Battle.</small>
              </span>
            </button>
            <button
              type="button"
              className={`btn btn-blue btn-hero ${joinOpen ? 'active' : ''}`}
              onClick={() => {
                setJoinOpen(true);
                setFormError('');
                window.setTimeout(() => nameRef.current?.focus(), 50);
              }}
              disabled={busy}
            >
              <span className="btn-icon">🔑</span>
              <span>
                <strong>Join with Code</strong>
                <small>Got an invite? Jump right in.</small>
              </span>
            </button>
          </div>

          {joinOpen && (
            <div className={`join-drawer ${inviteCode ? 'invited' : ''}`}>
              {inviteCode && (
                <div className="invite-banner">
                  <span className="invite-ball" aria-hidden="true">🎉</span>
                  <div>
                    <strong>You’re invited to a private battle!</strong>
                    <small>Room code <b>{inviteCode}</b> is ready. Pick a name and join.</small>
                  </div>
                </div>
              )}
              <div className="join-row">
                <div className="input-wrap code-input">
                  <span className="input-icon" aria-hidden="true">#</span>
                  <input
                    ref={codeRef}
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleJoin();
                    }}
                    placeholder="ROOM CODE"
                    aria-label="Room code"
                    autoComplete="off"
                    spellCheck={false}
                    disabled={Boolean(inviteCode)}
                  />
                </div>
                <button type="button" className="btn btn-green btn-join" onClick={handleJoin} disabled={busy}>
                  {busy ? 'Joining…' : 'Join Battle'} <span aria-hidden="true">→</span>
                </button>
                {!inviteCode && (
                  <button type="button" className="btn-ghost" onClick={closeJoin} aria-label="Close join form">
                    ✕
                  </button>
                )}
              </div>
              {inviteCode && (
                <button type="button" className="link-btn" onClick={closeJoin}>
                  Not invited? Create your own room instead
                </button>
              )}
              {formError && <p className="form-error" role="alert">{formError}</p>}
            </div>
          )}
          {!joinOpen && formError && <p className="form-error" role="alert">{formError}</p>}

          <div className="hero-perks">
            <span><b>60</b> cards unlocked</span>
            <span><b>7</b> draft modes</span>
            <span><b>0</b> pay-to-win</span>
          </div>
        </section>

        <section className="showcase" aria-label="Featured cards">
          <div className="showcase-arena">
            <div className="showcase-glow" />
            <div className="showcase-ring ring-outer" />
            <div className="showcase-ring ring-inner" />
            <div className="showcase-crest">
              <span className="crest-crown">♛</span>
              <span className="crest-label">CROWN DRAFT</span>
              <span className="crest-sub">PRIVATE BATTLES</span>
            </div>
            <div className="fan-card fan-1"><CardTile cardId="witch" size="lg" /></div>
            <div className="fan-card fan-2"><CardTile cardId="knight" size="lg" /></div>
            <div className="fan-card fan-3"><CardTile cardId="princess" size="lg" /></div>
            <div className="fan-card fan-4"><CardTile cardId="balloon" size="lg" /></div>
            <div className="fan-card fan-5"><CardTile cardId="mini_pekka" size="lg" /></div>
            <span className="showcase-spark s1">✦</span>
            <span className="showcase-spark s2">✦</span>
            <span className="showcase-spark s3">✧</span>
          </div>
          <div className="showcase-caption">
            <span>⚡</span> Live server-authoritative battles · room codes in seconds
          </div>
        </section>
      </main>

      <section className="modes-section">
        <div className="section-head">
          <h2>CHOOSE YOUR BATTLE</h2>
          <p>Every mode is free, every card is unlocked, and every match is a private room for two.</p>
        </div>
        <div className="modes-grid">
          {MODES.map((mode) => (
            <article key={mode.id} className="mode-preview" style={{ '--mode-accent': mode.accent } as CSSProperties}>
              <div className="mode-preview-icon">{mode.emoji}</div>
              <div className="mode-preview-body">
                <span className="mode-preview-badge">{mode.badge}</span>
                <h3>{mode.name}</h3>
                <p>{mode.description}</p>
                <small>{mode.format}</small>
              </div>
            </article>
          ))}
        </div>
      </section>

      <footer className="menu-footer">
        <span>No sign-up.</span>
        <span>No progression.</span>
        <span>No pay-to-win.</span>
        <span className="footer-copy">Fan-made tribute · Not affiliated with Supercell</span>
      </footer>
    </div>
  );
}
