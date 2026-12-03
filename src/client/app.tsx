import { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Language, Role } from '../shared/protocol';
import type { View } from '../shared/projection';
import { version } from '../../package.json';
import { Home, LanguageSelect, PairDisplay } from './home';
import { loadSession } from './room-link';
import { RoomScreen } from './room';
import { Rules } from './tutorial';
import { localize } from './text';
import './style.css';

type Theme = 'system' | 'light' | 'dark';

function themePreference(): Theme {
  const saved = localStorage.getItem('harbor-market:theme');
  return saved === 'light' || saved === 'dark' ? saved : 'system';
}

function preference(): Language {
  const saved = localStorage.getItem('harbor-market:language');
  return saved === 'en' || saved === 'hu' ? saved : navigator.language.toLowerCase().startsWith('hu') ? 'hu' : 'en';
}

const url = new URL(location.href);
const tv = url.pathname === '/tv';
const code = url.pathname.match(/^\/room\/([A-Z0-9]{5})$/)?.[1] ?? url.searchParams.get('room')?.toUpperCase() ?? '';
const requested = url.searchParams.get('view');
const role: Role = tv ? 'tv' : requested === 'host' || requested === 'spectator' ? requested : 'player';
const session = (tv || url.pathname.startsWith('/room/')) && code ? loadSession(code, role) : null;

function App() {
  const [theme, setTheme] = useState(themePreference);
  const [language, setLanguage] = useState(preference);
  const [gameLanguage, setGameLanguage] = useState<Language | null>(null);
  const [locked, setLocked] = useState(false);
  const [rules, setRules] = useState(url.searchParams.get('guide') === '1');
  const [unexpected, setUnexpected] = useState(false);
  const locale = gameLanguage ?? language;
  const strings = localize(locale);
  const { ui, text } = strings;

  const onLocale = useCallback((view: View) => {
    setGameLanguage(view.language);
    setLocked(view.phase !== 'lobby');
  }, []);

  useEffect(() => {
    if (theme === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
    localStorage.setItem('harbor-market:theme', theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.title = localize(locale).ui.brand;
    localStorage.setItem('harbor-market:language', language);
  }, [locale, language]);

  useEffect(() => {
    const report = () => {
      if (code) console.error(JSON.stringify({ room: code, code: 'INTERNAL' }));
      setUnexpected(true);
    };
    window.addEventListener('error', report);
    window.addEventListener('unhandledrejection', report);
    return () => {
      window.removeEventListener('error', report);
      window.removeEventListener('unhandledrejection', report);
    };
  }, []);

  return <>
    <header className={tv ? 'topbar tv-topbar' : 'topbar'}>
      <div className="topbar-inner content-width">
        <a className="brand" href="/"><span className="brand-mark" aria-hidden="true" />{ui.brand}</a>
        <div className="top-actions">
          <button type="button" className="quiet" onClick={() => setRules(true)}>{ui.rules}</button>
          {!locked && !session && <label className="compact"><span className="sr-only">{ui.language}</span>
            <LanguageSelect label={ui.language} value={language} strings={strings} change={setLanguage} /></label>}
          <label className="compact"><span className="sr-only">{ui.theme}</span>
            <select aria-label={ui.theme} value={theme} onChange={event => setTheme(event.target.value as Theme)}>
              <option value="system">{ui.system}</option><option value="light">{ui.light}</option><option value="dark">{ui.dark}</option>
            </select>
          </label>
        </div>
      </div>
    </header>
    {unexpected && <div className="content-width alert-wrap"><p className="error" role="alert">{strings.errors.INTERNAL}</p></div>}
    {session ? <RoomScreen session={session} strings={strings} onLocale={onLocale} /> :
      tv ? <PairDisplay strings={strings} /> :
      <Home strings={strings} language={locale} code={code} showRules={() => setRules(true)} />}
    {!tv && <footer className="footer content-width">
      <span>{ui.brand} <span aria-hidden="true">·</span> {text('version', { version })}</span>
      <a href="https://github.com/aronbodogai/harbor-market">{ui.source}</a>
    </footer>}
    {rules && <Rules strings={strings} close={() => setRules(false)} required={false} />}
  </>;
}

createRoot(document.getElementById('root')!).render(<App />);
