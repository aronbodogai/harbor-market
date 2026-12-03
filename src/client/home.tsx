import { useState, type FormEvent } from 'react';
import { type ErrorCode, type Language } from '../shared/protocol';
import { admit, RoomError, roomHref, saveSession } from './room-link';
import type { Strings } from './text';

type Panel = 'create' | 'join';

export function LanguageSelect({ value, strings, change, disabled, label }: {
  value: Language; strings: Strings; change: (value: Language) => void; disabled?: boolean; label: string;
}) {
  return <select aria-label={label} value={value} disabled={disabled} onChange={event => change(event.target.value as Language)}>
    <option value="en">{strings.ui.english}</option><option value="hu">{strings.ui.hungarian}</option>
  </select>;
}

export function Home({ strings, language, code, showRules }: {
  strings: Strings; language: Language; code: string; showRules: () => void;
}) {
  const { ui, errors } = strings;
  const [panel, setPanel] = useState<Panel>(code ? 'join' : 'create');
  const [room, setRoom] = useState(code);
  const [name, setName] = useState('');
  const [playing, setPlaying] = useState(true);
  const [gameLanguage, setGameLanguage] = useState<Language | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ErrorCode | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const button = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const watch = panel === 'join' && button?.value === 'watch';
    if (pending) return;
    if (!watch && (panel === 'join' || playing) && !name.trim()) {
      setError('INVALID_NAME');
      return;
    }
    setPending(true);
    setError(null);
    try {
      if (panel === 'create') {
        const data = await admit('rooms', { language: gameLanguage ?? language, name: playing ? name : undefined });
        if (data.playerToken) saveSession({ room: data.room, role: 'player', token: data.playerToken });
        saveSession({ ...data, role: 'host' });
        location.assign(roomHref(data.room, 'host'));
      } else {
        const data = watch ? await admit('watch', { room }) : await admit('join', { room, name });
        const role = watch ? 'spectator' : 'player';
        saveSession({ ...data, role });
        location.assign(roomHref(data.room, role));
      }
    } catch (reason) {
      setError(reason instanceof RoomError ? reason.code : 'INTERNAL');
      setPending(false);
    }
  }

  return <main className="home content-width">
    <section className="hero">
      <div className="hero-copy">
        <p className="label">{ui.heroDetail}</p>
        <h1>{ui.homeTitle}</h1>
        <p>{ui.pitch}</p>
        <div className="hero-actions">
          <button type="button" className="hero-rule" onClick={showRules}>{ui.rules} <span aria-hidden="true">↗</span></button>
          <a className="hero-link" href="/tv">{ui.playTv} <span aria-hidden="true">↗</span></a>
        </div>
      </div>
    </section>
    <section className="home-panel panel" aria-label={ui.roomActions}>
      <nav className="entry-switch" aria-label={ui.chooseView}>
        <button type="button" aria-pressed={panel === 'create'} onClick={() => { setError(null); setPanel('create'); }}>{ui.create}</button>
        <button type="button" aria-pressed={panel === 'join'} onClick={() => { setError(null); setPanel('join'); }}>{ui.join}</button>
      </nav>
      <form className="entry-form" onSubmit={event => void submit(event)}>
        <fieldset disabled={pending}>
          {panel === 'create' && <label className="switch-label">
            <input type="checkbox" checked={playing} onChange={event => setPlaying(event.target.checked)} />{ui.playToo}
          </label>}
          <div className="form-grid">
            {panel === 'join' && <label>{ui.roomCode}<input value={room} onChange={event => setRoom(event.target.value.toUpperCase())}
              maxLength={5} minLength={5} aria-required="true" required autoCapitalize="characters" autoComplete="off" /></label>}
            {(panel === 'join' || playing) && <label>{ui.name}<input value={name} onChange={event => setName(event.target.value)}
              placeholder={ui.nameHint} maxLength={28} autoComplete="nickname" /></label>}
            {panel === 'create' && <label>{ui.gameLanguage}<LanguageSelect label={ui.gameLanguage} value={gameLanguage ?? language} strings={strings} change={setGameLanguage} /></label>}
          </div>
          {error && <p className="error" role="alert">{errors[error]}</p>}
          <div className="actions">
            <button type="submit" className="primary">{panel === 'create' ? ui.create : ui.join}</button>
            {panel === 'join' && <button type="submit" value="watch">{ui.watch}</button>}
          </div>
        </fieldset>
      </form>
    </section>
  </main>;
}

export function PairDisplay({ strings }: { strings: Strings }) {
  const { ui, errors } = strings;
  const [code, setCode] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ErrorCode | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const room = await admit('pair', { code });
      saveSession({ ...room, role: 'tv' });
      location.assign(roomHref(room.room, 'tv'));
    } catch (reason) {
      setError(reason instanceof RoomError ? reason.code : 'INTERNAL');
      setPending(false);
    }
  }

  return <main className="content-width pair-page">
    <section className="panel pair-panel">
      <div className="screen-mark" aria-hidden="true" />
      <h1>{ui.pairTitle}</h1>
      <p className="muted">{ui.pairHelp}</p>
      <form onSubmit={event => void submit(event)}>
        <label>{ui.tvCode}<input required inputMode="numeric" pattern="[0-9]{6}" value={code}
          onChange={event => setCode(event.target.value.replace(/\D/g, ''))} maxLength={6} autoComplete="off" /></label>
        {error && <p className="error" role="alert">{errors[error]}</p>}
        <button type="submit" className="primary" disabled={pending}>{ui.pair}</button>
      </form>
    </section>
  </main>;
}
