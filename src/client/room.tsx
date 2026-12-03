import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { maxSeats, minSeats } from '../engine/game';
import type { View } from '../shared/projection';
import type { Ack, ErrorCode } from '../shared/protocol';
import { type Intent, type Session, RoomError, clearSession, loadSession, roomHref, useRoomSocket } from './room-link';
import { Markets, MarketHeading, OfferEditor, SettlementTable, Standings } from './market';
import { Dialog } from './dialog';
import { LanguageSelect } from './home';
import { localize, type Strings } from './text';

type Command = (action: Intent) => Promise<Ack | undefined>;
const rulesKey = 'harbor-market:rules-read';

function Rules({ strings, close, required }: { strings: Strings; close: () => void; required: boolean }) {
  return <Dialog title={strings.ui.rules} close={close} required={required}>
    <div className="rules-body">{strings.rules.map((paragraph, index) => <p key={index}>{paragraph}</p>)}</div>
    <div className="dialog-actions"><button type="button" className="primary" onClick={close}>
      {required ? strings.ui.acceptRules : strings.ui.close}</button></div>
  </Dialog>;
}

export { Rules };

function Invite({ room, strings, close }: { room: string; strings: Strings; close: () => void }) {
  const [qr, setQr] = useState('');
  const [copied, setCopied] = useState(false);
  const { ui } = strings;
  const link = new URL('/?room=' + room, location.origin).href;
  useEffect(() => {
    let active = true;
    void QRCode.toDataURL(link, { width: 224, margin: 2, color: { dark: '#10121a', light: '#ffffff' } })
      .then(data => { if (active) setQr(data); }).catch(() => undefined);
    return () => { active = false; };
  }, [link]);
  return <Dialog title={ui.invite} close={close}>
    <p>{ui.shareHelp}</p>
    {qr && <img className="invite-qr" width="224" height="224" src={qr} alt={ui.inviteQr} />}
    <input aria-label={ui.invite} className="invite-link" readOnly value={link} onFocus={event => event.currentTarget.select()} />
    <div className="dialog-actions">
      <button type="button" className="primary" onClick={() => {
        void navigator.clipboard?.writeText(link).then(() => setCopied(true)).catch(() => undefined);
      }}>{copied ? ui.linkCopied : ui.copyLink}</button>
      <button type="button" onClick={close}>{ui.close}</button>
    </div>
  </Dialog>;
}

function Roster({ view, strings, disabled, command }: { view: View; strings: Strings; disabled: boolean; command: Command }) {
  const { ui, text } = strings;
  const host = view.role === 'host';
  return <section className="panel roster">
    <div className="panel-heading"><h2>{ui.seats}</h2><span className="label">
      {text('seatsCount', { count: view.seats.length, max: maxSeats })}
    </span></div>
    {view.seats.length === 0 && <p className="muted">{ui.seatEmpty}</p>}
    <ul className="traders">{view.seats.map(seat => <li key={seat.id}>
      <span className="avatar" aria-hidden="true">{Array.from(seat.name)[0]?.toLocaleUpperCase()}</span>
      <span className="trader-name">{seat.name}</span>
      <span className="seat-kind">{seat.frozen ? ui.frozen : seat.kind === 'human' ? ui.human : ui[seat.kind]}</span>
      {host && !seat.frozen && view.phase !== 'finished' && <button type="button" className="remove"
        aria-label={text(view.phase === 'lobby' ? 'removeSeat' : 'freezeSeat', { name: seat.name })}
        disabled={disabled} onClick={() => void command({ type: 'remove_seat', seatId: seat.id })}>×</button>}
    </li>)}</ul>
  </section>;
}

function HostControls({ view, strings, command, disabled, settings }: {
  view: View; strings: Strings; command: Command; disabled: boolean; settings?: boolean;
}) {
  const [invite, setInvite] = useState(false);
  const [pair, setPair] = useState<Ack['pair']>();
  const { ui } = strings;
  const ready = view.seats.length >= minSeats && view.seats.some(seat => seat.kind === 'human');

  async function createPair() {
    const result = await command({ type: 'pair_tv' });
    if (result?.pair) setPair(result.pair);
  }

  function download(replay: NonNullable<Ack['replay']>) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(replay, null, 2)], { type: 'application/json' }));
    const anchor = document.createElement('a');
    anchor.download = 'harbor-market-' + view.code + '.json';
    anchor.href = url;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <section className="panel host-controls">
    {settings && <h2>{ui.controls}</h2>}
    <div className="actions">
      {settings && <button type="button" onClick={() => setInvite(true)}>{ui.invite}</button>}
      {settings && <button type="button" disabled={disabled || view.seats.length >= maxSeats}
        onClick={() => void command({ type: 'add_bot' })}>{ui.addBot}</button>}
      <button type="button" disabled={disabled} onClick={() => void createPair()}>{ui.pairTv}</button>
      {view.phase === 'finished' && <button type="button" className="primary" disabled={disabled}
        onClick={() => void command({ type: 'export_game' }).then(ack => { if (ack?.replay) download(ack.replay); })}>{ui.export}</button>}
    </div>
    {settings && <>
      <div className="host-settings">
        <label>{ui.gameLanguage}<LanguageSelect label={ui.gameLanguage} value={view.language} strings={strings} disabled={disabled} change={language =>
          void command({ type: 'settings', language, allowAgents: view.allowAgents })} /></label>
        <label className="switch-label"><input type="checkbox" checked={view.allowAgents} disabled={disabled} onChange={event =>
          void command({ type: 'settings', language: view.language, allowAgents: event.target.checked })} />{ui.allowAgents}</label>
      </div>
      <button type="button" className="primary start-button" disabled={!ready || disabled}
        onClick={() => void command({ type: 'start' })}>{ui.start}</button>
      {!ready && <p className="muted">{ui.needSeats}</p>}
    </>}
    {invite && <Invite room={view.code} strings={strings} close={() => setInvite(false)} />}
    {pair && <Dialog title={ui.pairStarted} close={() => setPair(undefined)}>
      <p className="pair-code">{pair.code}</p><p>{ui.pairingTime}</p>
      <div className="dialog-actions"><a className="button-link" href="/tv" target="_blank" rel="noreferrer">{ui.openTv}</a>
        <button type="button" onClick={() => setPair(undefined)}>{ui.close}</button></div>
    </Dialog>}
  </section>;
}

export function RoomScreen({ session, strings, onLocale }: {
  session: Session; strings: Strings; onLocale: (view: View) => void;
}) {
  const { snapshot, connection, error: serverError, send } = useRoomSocket(session);
  const view = snapshot?.view;
  const [error, setError] = useState<ErrorCode | null>(null);
  const [gate, setGate] = useState((session.role === 'player' || session.role === 'host') && localStorage.getItem(rulesKey) !== '1');
  const locale = view ? localize(view.language) : strings;
  const { ui, errors } = locale;
  const disabled = connection !== 'connected';
  const display = session.role === 'tv';
  const otherRole = session.role === 'host' ? 'player' : 'host';
  const companion = session.role === 'player' || session.role === 'host' ? loadSession(session.room, otherRole) : null;

  useEffect(() => { if (view) onLocale(view); }, [view, onLocale]);

  const command: Command = async action => {
    setError(null);
    try { return await send(action); } catch (reason) {
      setError(reason instanceof RoomError ? reason.code : 'INTERNAL');
      return undefined;
    }
  };

  function dismissRules() {
    localStorage.setItem(rulesKey, '1');
    setGate(false);
  }

  function leave() {
    clearSession(session);
    location.assign(display ? '/tv' : '/');
  }

  return <main className={'room-screen content-width' + (display ? ' tv-board' : '')}>
    <div className="room-status">
      <span className="room-chip"><span>{ui.roomCode}</span><strong>{session.room}</strong></span>
      <span className={'connection ' + connection} role="status">{ui[connection]}</span>
      <div className="room-nav">
        {companion && <a className="button-link" href={roomHref(session.room, otherRole)}>{ui[otherRole === 'host' ? 'hostView' : 'traderView']}</a>}
        <button type="button" className="quiet" onClick={leave}>{ui.leave}</button>
      </div>
    </div>
    {(error || serverError) && <p className="error" role="alert">{errors[(error || serverError)!]}</p>}
    {view?.phase === 'lobby' && <>
      <div className="lobby-heading">
        <div className="label">{ui[session.role]}</div>
        <h1>{ui.lobby}</h1>
        <div className="lobby-code" aria-label={ui.roomCode}>{view.code}</div>
        {view.role !== 'host' && <p className="muted">{ui.waitHost}</p>}
      </div>
      <div className="room-grid">
        <Roster view={view} strings={locale} command={command} disabled={disabled} />
        {view.role === 'host' && <HostControls view={view} strings={locale} command={command} settings disabled={disabled} />}
      </div>
    </>}
    {view && view.phase !== 'lobby' && <>
      <MarketHeading view={view} offset={snapshot.offset} strings={locale} />
      {view.phase !== 'finished' && <Markets view={view} strings={locale} />}
      <div className="day-grid">
        {view.role === 'player' && view.phase === 'offer' && view.self && <OfferEditor
          key={view.day} view={view} offset={snapshot.offset} strings={locale} disabled={disabled}
          submit={async offer => { await command({ type: 'choose', day: view.day, offer }); }} />}
        {view.phase !== 'offer' && view.settlements.at(-1) && <SettlementTable
          settlement={view.settlements.at(-1)!} view={view} strings={locale} />}
        <Standings view={view} strings={locale} />
      </div>
      {view.phase === 'finished' && view.settlements.length > 1 && <details className="history">
        <summary>{ui.results}</summary>
        {[...view.settlements].slice(0, -1).reverse().map(settlement => <SettlementTable key={settlement.day}
          settlement={settlement} view={view} strings={locale} />)}
      </details>}
      {view.role === 'host' && <details className="history"><summary>{ui.controls}</summary>
        <HostControls view={view} strings={locale} command={command} disabled={disabled} />
        {view.phase !== 'finished' && <Roster view={view} strings={locale} command={command} disabled={disabled} />}
      </details>}
    </>}
    {view && gate && <Rules required strings={locale} close={dismissRules} />}
  </main>;
}
