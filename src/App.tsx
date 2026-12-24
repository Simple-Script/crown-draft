import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { GameModeId, RoomPublic, Team } from '../shared/types';
import { emitAck, socket } from './lib/socket';
import {
  clearSession,
  getUrlRoom,
  inviteUrl,
  loadName,
  loadSession,
  saveName,
  saveSession,
  setUrlRoom,
  type StoredSession,
} from './lib/session';
import { initFirebaseAuth } from './lib/firebase';
import Menu, { Brand } from './components/Menu';
import Lobby from './components/Lobby';
import Draft from './components/Draft';
import DeckBuilder from './components/DeckBuilder';
import Battle from './components/Battle';

type ToastTone = 'info' | 'error' | 'success';

interface Toast {
  id: number;
  message: string;
  tone: ToastTone;
}

interface JoinResponse {
  code: string;
  playerId: string;
  token: string;
  team: Team;
  state: RoomPublic;
}

const TOAST_ICONS: Record<ToastTone, string> = { info: 'ℹ️', error: '⚠️', success: '✅' };

export default function App() {
  const inviteFromUrl = useMemo(() => getUrlRoom(), []);
  const initialSession = useMemo(() => {
    const stored = loadSession();
    if (stored && inviteFromUrl && stored.code !== inviteFromUrl) return null;
    if (stored && !inviteFromUrl) return stored;
    if (stored && stored.code === inviteFromUrl) return stored;
    return null;
  }, [inviteFromUrl]);
  const initialName = useMemo(() => loadName(), []);

  const [connected, setConnected] = useState(socket.connected);
  const [roomState, setRoomState] = useState<RoomPublic | null>(null);
  const [sessionState, setSessionState] = useState<StoredSession | null>(initialSession);
  const [resuming, setResuming] = useState(Boolean(initialSession));
  const [inviteCode, setInviteCode] = useState<string | null>(inviteFromUrl && !initialSession ? inviteFromUrl : null);
  const [busy, setBusy] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const roomRef = useRef<RoomPublic | null>(null);
  const sessionRef = useRef<StoredSession | null>(initialSession);
  const resumeInFlight = useRef(false);
  const toastId = useRef(1);

  const notify = useCallback((message: string, tone: ToastTone = 'info') => {
    const id = toastId.current++;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4600);
  }, []);

  const applyRoom = useCallback((next: RoomPublic | null) => {
    roomRef.current = next;
    setRoomState(next);
  }, []);

  const applySession = useCallback((next: StoredSession | null) => {
    sessionRef.current = next;
    setSessionState(next);
  }, []);

  const resetToMenu = useCallback(
    (message?: string, tone: ToastTone = 'info') => {
      clearSession();
      applySession(null);
      applyRoom(null);
      setResuming(false);
      setInviteCode(null);
      setUrlRoom(null);
      if (message) notify(message, tone);
    },
    [applyRoom, applySession, notify],
  );

  const resumeSession = useCallback(
    async (stored: StoredSession) => {
      if (resumeInFlight.current) return;
      resumeInFlight.current = true;
      setResuming(true);
      const res = await emitAck<JoinResponse>('room:resume', {
        code: stored.code,
        playerId: stored.playerId,
        token: stored.token,
      });
      resumeInFlight.current = false;
      if (res.ok && res.data) {
        const next: StoredSession = { ...stored, code: res.data.code, team: res.data.team, savedAt: Date.now() };
        saveSession(next);
        applySession(next);
        applyRoom(res.data.state);
        setResuming(false);
        setInviteCode(null);
        setUrlRoom(res.data.code);
        return;
      }
      const code = res.error?.code;
      if (sessionRef.current?.code === stored.code && sessionRef.current?.playerId === stored.playerId) {
        clearSession();
        applySession(null);
        applyRoom(null);
      }
      setResuming(false);
      setUrlRoom(null);
      if (code === 'ROOM_NOT_FOUND' || code === 'INVALID_SESSION') {
        notify('That room is no longer available. Create a new room to play.', 'info');
      } else {
        notify(res.error?.message ?? 'Could not rejoin the room.', 'error');
      }
    },
    [applyRoom, applySession, notify],
  );

  // Socket lifecycle: initial connection, reconnects, state pushes, and room closure.
  useEffect(() => {
    const onConnect = () => {
      setConnected(true);
      const stored = sessionRef.current;
      if (stored) void resumeSession(stored);
      else setResuming(false);
    };
    const onDisconnect = () => {
      setConnected(false);
    };
    const onState = (state: RoomPublic) => {
      const stored = sessionRef.current;
      if (!stored || stored.code !== state.code) return;
      if (stored.team !== state.yourTeam) {
        const next = { ...stored, team: state.yourTeam };
        saveSession(next);
        applySession(next);
      }
      applyRoom(state);
      setResuming(false);
    };
    const onClosed = (payload: { code?: string; message?: string }) => {
      const stored = sessionRef.current;
      if (!stored || (payload.code && payload.code !== stored.code)) return;
      resetToMenu(payload.message || 'The room closed.', 'info');
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('room:state', onState);
    socket.on('room:closed', onClosed);
    if (socket.connected) onConnect();

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('room:state', onState);
      socket.off('room:closed', onClosed);
    };
  }, [applyRoom, applySession, notify, resetToMenu, resumeSession]);

  const enterRoom = (data: JoinResponse, name: string) => {
    const next: StoredSession = {
      code: data.code,
      playerId: data.playerId,
      token: data.token,
      team: data.team,
      name,
      savedAt: Date.now(),
    };
    saveSession(next);
    saveName(name);
    applySession(next);
    applyRoom(data.state);
    setInviteCode(null);
    setResuming(false);
    setUrlRoom(data.code);
    void initFirebaseAuth();
  };

  const createRoom = async (name: string) => {
    if (busy) return;
    setBusy(true);
    const res = await emitAck<JoinResponse>('room:create', { name });
    setBusy(false);
    if (!res.ok || !res.data) {
      notify(res.error?.message ?? 'Could not create a room.', 'error');
      return;
    }
    enterRoom(res.data, name);
  };

  const joinRoom = async (code: string, name: string) => {
    if (busy) return;
    setBusy(true);
    const clean = code.trim().toUpperCase();
    const res = await emitAck<JoinResponse>('room:join', { code: clean, name });
    setBusy(false);
    if (!res.ok || !res.data) {
      notify(res.error?.message ?? 'Could not join that room.', 'error');
      return;
    }
    enterRoom(res.data, name);
  };

  const sendAction = async <T = undefined,>(event: string, payload: unknown): Promise<{ ok: boolean; data?: T }> => {
    const res = await emitAck<T>(event, payload);
    if (!res.ok) {
      notify(res.error?.message ?? 'That action could not be completed.', 'error');
      return { ok: false };
    }
    return { ok: true, data: res.data };
  };

  const leaveRoom = () => {
    // Tell the server first while this socket is still bound to the room, then
    // clear the local session immediately so the menu feels instant.
    void emitAck('room:leave', {});
    resetToMenu();
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      notify(label, 'success');
    } catch {
      try {
        const area = document.createElement('textarea');
        area.value = text;
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(area);
        notify(ok ? label : 'Copy failed — select and copy the text manually.', ok ? 'success' : 'error');
      } catch {
        notify('Copy failed — select and copy the text manually.', 'error');
      }
    }
  };

  const handleSetMode = (mode: GameModeId) => {
    void sendAction('room:setMode', { mode });
  };

  const handleReady = (ready: boolean) => {
    void sendAction('room:ready', { ready });
  };

  const handlePick = async (cardId: string) => {
    const res = await sendAction('room:draftPick', { cardId });
    return res.ok;
  };

  const handleDeck = async (deck: string[]) => {
    const res = await sendAction('room:submitDeck', { deck });
    return res.ok;
  };

  const handlePlay = async (handIndex: number, x: number, y: number) => {
    const res = await sendAction<{ cardId: string }>('room:play', { handIndex, x, y });
    return res.ok;
  };

  const handleRematch = async () => {
    const res = await sendAction('room:rematch', {});
    return res.ok;
  };

  const handleNotice = useCallback(
    (message: string, tone: ToastTone = 'info') => {
      notify(message, tone);
    },
    [notify],
  );

  const link = roomState ? inviteUrl(roomState.code) : '';

  let content: React.ReactNode;
  if (roomState) {
    switch (roomState.phase) {
      case 'lobby':
        content = (
          <Lobby
            room={roomState}
            onSetMode={handleSetMode}
            onReady={handleReady}
            onLeave={leaveRoom}
            onCopy={(text, label) => void copyText(text, label)}
            inviteLink={link}
          />
        );
        break;
      case 'deckbuild':
        content = (
          <DeckBuilder
            room={roomState}
            onSubmitDeck={handleDeck}
            onLeave={leaveRoom}
          />
        );
        break;
      case 'draft':
        content = <Draft room={roomState} onPick={handlePick} onLeave={leaveRoom} />;
        break;
      case 'battle':
      case 'result':
        content = roomState.battle ? (
          <Battle
            room={roomState}
            battle={roomState.battle}
            onPlay={handlePlay}
            onRematch={handleRematch}
            onLeave={leaveRoom}
            onNotice={handleNotice}
          />
        ) : (
          <div className="loading-screen compact">
            <span className="spinner big" />
            <h2>Loading the arena…</h2>
          </div>
        );
        break;
      default:
        content = null;
    }
  } else if (resuming) {
    content = (
      <div className="loading-screen" data-testid="resume-loading">
        <div className="loading-glow" aria-hidden="true" />
        <Brand />
        <span className="spinner big" />
        <h2>Rejoining your battle…</h2>
        <p>Restoring your seat and the latest game state.</p>
      </div>
    );
  } else {
    content = (
      <Menu
        connected={connected}
        inviteCode={inviteCode}
        busy={busy}
        initialName={initialName}
        onCreate={(name) => void createRoom(name)}
        onJoin={(code, name) => void joinRoom(code, name)}
        onDismissInvite={() => {
          setInviteCode(null);
          setUrlRoom(null);
        }}
      />
    );
  }

  return (
    <div className="app">
      {content}

      {roomState && !connected && (
        <div className="reconnect-overlay" data-testid="reconnect-overlay" role="alert">
          <div className="reconnect-card">
            <span className="spinner big" />
            <h2>Connection lost</h2>
            <p>Rejoining room <b>{roomState.code}</b>… Your seat and match are held for a short time.</p>
          </div>
        </div>
      )}

      {toasts.length > 0 && (
        <div className="toast-stack" aria-live="polite">
          {toasts.map((toast) => (
            <div key={toast.id} className={`toast ${toast.tone}`} role={toast.tone === 'error' ? 'alert' : 'status'}>
              <span className="toast-icon">{TOAST_ICONS[toast.tone]}</span>
              <span>{toast.message}</span>
              <button type="button" className="toast-close" onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))} aria-label="Dismiss">
                ×
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
