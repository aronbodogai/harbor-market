import { useEffect, useRef, useState } from 'react';
import { Dialog } from './dialog';
import type { Strings } from './text';
import './tutorial.css';

type RulesProps = { strings: Strings; close: () => void; required: boolean };

export function Rules({ strings, close, required }: RulesProps) {
  const [written, setWritten] = useState(false);
  return <Dialog title={strings.ui.rules} close={close} required={required}>
    <div className="rules-body rules-guide">
      <div className="guide-tabs" aria-label={strings.ui.rules}>
        <button type="button" aria-pressed={!written} onClick={() => setWritten(false)}>{strings.tutorial.animation}</button>
        <button type="button" aria-pressed={written} onClick={() => setWritten(true)}>{strings.tutorial.written}</button>
      </div>
      {written ? <div className="guide-written">{strings.rules.map((paragraph, index) => <p key={index}>{paragraph}</p>)}</div> :
        <>
          <Walkthrough key={strings.language} strings={strings} />
          <a className="guide-credit" href="https://elevenlabs.io/" target="_blank" rel="noreferrer">{strings.tutorial.credit}</a>
        </>}
    </div>
    <div className="dialog-actions"><button type="button" className="primary" onClick={close}>
      {required ? strings.ui.acceptRules : strings.ui.close}</button></div>
  </Dialog>;
}

function clip(language: Strings['language'], scene: number) {
  return '/narration/' + language + '/s' + (scene + 1) + '.mp3';
}

function Walkthrough({ strings }: { strings: Strings }) {
  const audio = useRef<HTMLAudioElement>(null);
  const chapters = Object.keys(strings.ex) as Array<keyof Strings['ex']>;
  const [scene, setScene] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [finished, setFinished] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [duration, setDuration] = useState(0);
  const { tutorial, guide } = strings;
  const chapter = chapters[scene]!;

  useEffect(() => {
    const element = audio.current;
    return () => { element?.pause(); };
  }, []);

  function play(media: HTMLAudioElement) {
    setUnavailable(false);
    const source = media.src;
    void media.play().catch((error: unknown) => {
      if (!(error instanceof DOMException && error.name === 'AbortError') && media.isConnected && media.src === source) {
        setUnavailable(true);
      }
    });
  }

  function goTo(index: number, playNext: boolean) {
    const media = audio.current;
    if (!media || index < 0 || index >= chapters.length) return;
    media.pause();
    media.src = clip(strings.language, index);
    setScene(index);
    setElapsed(0);
    setDuration(0);
    setPlaying(false);
    setFinished(false);
    setUnavailable(false);
    if (playNext) play(media);
  }

  function toggle() {
    const media = audio.current;
    if (!media) return;
    if (finished) goTo(0, true);
    else if (!media.paused) media.pause();
    else {
      if (media.error) media.load();
      play(media);
    }
  }

  const animatedFraction = (playing || elapsed > 0) && duration > 0 ? elapsed / duration : 1;
  return <div className="guide-walkthrough">
    <audio ref={audio} preload="metadata" src={clip(strings.language, 0)}
      onLoadedMetadata={event => setDuration(event.currentTarget.duration)}
      onTimeUpdate={event => setElapsed(event.currentTarget.currentTime)}
      onPlay={() => setPlaying(true)}
      onPause={() => setPlaying(false)}
      onError={() => { setPlaying(false); setUnavailable(true); }}
      onEnded={() => {
        if (scene + 1 < chapters.length) goTo(scene + 1, true);
        else { setPlaying(false); setFinished(true); }
      }} />
    <div className="guide-heading">
      <h3>{strings.tutorialTitles[chapter]}</h3>
      <span className="label">{guide('scene', { at: scene + 1, total: chapters.length })}</span>
    </div>
    <TutorialStage key={scene} scene={scene} strings={strings} fraction={animatedFraction} />
    <p className="guide-caption" aria-live="polite" aria-atomic="true">{strings.ex[chapter]}</p>
    <progress className="guide-progress" aria-label={tutorial.playback} max={duration || 1} value={elapsed} />
    {unavailable && <p className="muted" role="status">{tutorial.audioUnavailable}</p>}
    <div className="guide-controls">
      <button type="button" onClick={() => goTo(scene - 1, playing)} disabled={scene === 0}>{tutorial.previous}</button>
      <button type="button" className="primary" onClick={toggle}>
        {finished ? tutorial.replay : playing ? tutorial.pause : tutorial.play}
      </button>
      <button type="button" onClick={() => goTo(scene + 1, playing)} disabled={scene === chapters.length - 1}>{tutorial.next}</button>
    </div>
  </div>;
}

function Crates({ total, sold = total }: { total: number; sold?: number }) {
  return <span className="guide-crates">{Array.from({ length: total }, (_, index) =>
    <i className={index < sold ? 'guide-crate filled' : 'guide-crate'} key={index} />)}</span>;
}

function TutorialStage({ scene, strings, fraction }: { scene: number; strings: Strings; fraction: number }) {
  const { ui, guide, tutorial, number } = strings;
  const names = ['Ada', 'Béla'];
  const fills = Math.min(5, Math.max(0, Math.floor(fraction * 8) - 2));
  let content;

  switch (scene) {
    case 0:
      content = <div className="guide-buyers">
        {([{ buyer: 'ferry', capacity: 5, max: 6 }, { buyer: 'hotel', capacity: 3, max: 9 }] as const).map(item =>
          <section className="guide-board" key={item.buyer}>
            <strong><i className={'buyer-symbol ' + item.buyer} />{ui[item.buyer]}</strong>
            <dl>
              <div><dt>{ui.capacity}</dt><dd>{number(item.capacity)}</dd></div>
              <div><dt>{ui.askRange}</dt><dd>{strings.text('range', { min: 3, max: item.max })}</dd></div>
            </dl>
          </section>)}
      </div>;
      break;
    case 1:
      content = <div className="guide-sealed">
        <div className="guide-board"><span className="label">{ui.clock}</span><strong className="guide-clock">00:40</strong></div>
        <div className="guide-board">
          <span className="label">{tutorial.sealed}</span><strong>{ui.ferry}</strong>
          <div className="guide-offer"><Crates total={2} /><span>{guide('offerTotal', { quantity: 2, price: 3 })}</span></div>
        </div>
      </div>;
      break;
    case 2:
      content = <div className="guide-queue">
        <div className="guide-board"><span className="label">{tutorial.lowest}</span>
          <strong>{guide('gross', { count: 3 })}</strong><Crates total={2} /></div>
        <div className="guide-board"><span className="label">{tutorial.samePrice}</span>
          <strong>{guide('gross', { count: 5 })}</strong>
          <ol>{['Béla', 'Ada', 'Béla'].map((name, index) =>
            <li className={index < Math.max(1, Math.ceil(fraction * 3)) ? 'guide-highlight' : undefined}
              key={index}>{name}</li>)}</ol>
        </div>
      </div>;
      break;
    case 3:
      content = <div className="guide-fill guide-board">
        <div className="guide-row"><strong>{ui.ferry}</strong><span>{guide('left', { count: 5 - fills })}</span></div>
        {names.map((name, index) => {
          const sold = index === 0 ? Math.min(fills, 3) : Math.max(fills - 3, 0);
          return <div className="guide-row" key={name}><span>{name}</span><Crates total={3} sold={sold} />
            <strong>{guide('sold', { sold, offered: 3 })}</strong></div>;
        })}
      </div>;
      break;
    case 4:
      content = <div className="guide-buyers">
        {names.map((name, index) => <section key={name} className="guide-board">
          <strong>{name}</strong>
          <dl><div><dt>{tutorial.earns}</dt><dd>{number(9 + index)}</dd></div>
            <div><dt>{tutorial.fees}</dt><dd>−{number(6)}</dd></div>
            <div className="guide-profit"><dt>{ui.profit}</dt><dd>+{number(3 + index)}</dd></div></dl>
        </section>)}
      </div>;
      break;
    default:
      content = <div className="guide-board guide-ranks">
        <div className="guide-row guide-rank"><span>{ui.rank}</span><span>{ui.trader}</span><span>{ui.total}</span><span>{ui.filled}</span></div>
        {[['Béla', 24, 8], ['Ada', 24, 7], ['Dani', 19, 7]].map(([name, score, filled], index) =>
          <div className={'guide-row guide-rank' + (index === 0 ? ' guide-highlight' : '')} key={name}>
            <span>{number(index + 1)}</span><strong>{name}</strong><span>{number(Number(score))}</span><span>{number(Number(filled))}</span>
          </div>)}
      </div>;
  }
  return <div className="guide-stage" aria-hidden="true">
    {scene === 0 && <span className="guide-demo label">{tutorial.demo}</span>}
    {content}
  </div>;
}
