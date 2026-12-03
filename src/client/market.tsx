import { useEffect, useState } from 'react';
import { buyers, feePerCrate, minAsk, offerMs, revealMs, type Buyer, type Offer, type Settlement, type Terms } from '../engine/game';
import type { View } from '../shared/projection';
import type { Strings } from './text';

export function seatName(view: View, id: string) {
  return view.seats.find(seat => seat.id === id)?.name ?? id;
}

function clockAt(deadline: number, offset: number) {
  return Math.max(0, deadline - Date.now() - offset);
}

export function MarketHeading({ view, offset, strings }: { view: View; offset: number; strings: Strings }) {
  const { ui, text, seconds } = strings;
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (view.deadline === null) return;
    const interval = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(interval);
  }, [view.deadline]);
  const phase = view.phase === 'offer' ? ui.offersOpen : view.phase === 'reveal' ? ui.dayResult : ui.finalResult;
  const duration = view.phase === 'offer' ? offerMs : revealMs;
  const remaining = view.deadline === null ? 0 : Math.min(duration, Math.max(0, view.deadline - now - offset));
  const count = Math.ceil(remaining / 1000);
  const winners = view.standings.filter(row => row.rank === 1).map(row => seatName(view, row.id));
  return <section className="market-heading">
    <div>
      <p className="label">{text('day', { day: view.day, total: view.days })}</p>
      <h1>{phase}</h1>
      {view.phase === 'finished' && <p className="winner">{winners.length > 1 ? ui.winners : ui.winner} <strong>{winners.join(' · ')}</strong></p>}
    </div>
    {view.deadline !== null && <div className="clock">
      <span className="label">{ui.clock}</span>
      <output aria-live="off">{seconds(Math.floor(count / 60))}:{seconds(count % 60)}</output>
      <progress aria-label={ui.clock} value={remaining} max={duration} />
      {remaining === 0 && <small aria-live="polite">{view.phase === 'offer' ? ui.waitingReveal : ui.waitingDay}</small>}
    </div>}
  </section>;
}

export function Markets({ view, strings }: { view: View; strings: Strings }) {
  return <div className="market-cards">
    {view.terms.map(term => <BuyerCard key={term.buyer} term={term} view={view} strings={strings} />)}
  </div>;
}

function BuyerCard({ term, view, strings }: { term: Terms; view: View; strings: Strings }) {
  const { ui, number, text } = strings;
  return <section className={'panel buyer-card ' + term.buyer}>
    <h2><i className={'buyer-symbol ' + term.buyer} aria-hidden="true" />{ui[term.buyer]}</h2>
    <dl className="buyer-metrics">
      <div><dt>{ui.capacity}</dt><dd>{number(term.capacity)}</dd></div>
      <div><dt>{ui.askRange}</dt><dd>{text('range', { min: minAsk, max: term.cap })}</dd></div>
    </dl>
    <h3 className="label">{ui.priority}</h3>
    <ol className="priority">{term.priority.map(id => <li key={id}>{seatName(view, id)}</li>)}</ol>
  </section>;
}

export function OfferEditor({ view, offset, strings, disabled, submit }: {
  view: View; offset: number; strings: Strings; disabled: boolean; submit: (offer: Offer | null) => Promise<void>;
}) {
  const { ui, text, number } = strings;
  const accepted = view.self?.offer;
  const [buyer, setBuyer] = useState<Buyer>(accepted?.buyer ?? 'ferry');
  const [quantity, setQuantity] = useState(accepted?.quantity ?? 1);
  const [price, setPrice] = useState(accepted?.price ?? minAsk);
  const [submitting, setSubmitting] = useState(false);
  const cap = view.terms.find(term => term.buyer === buyer)!.cap;
  const blocked = disabled || submitting;
  const priceChoices = Array.from({ length: cap - minAsk + 1 }, (_, index) => minAsk + index);

  function pickBuyer(value: Buyer) {
    setBuyer(value);
    setPrice(current => Math.min(current, view.terms.find(term => term.buyer === value)!.cap));
  }

  async function send(offer: Offer | null) {
    if (blocked || view.deadline === null || clockAt(view.deadline, offset) === 0) return;
    setSubmitting(true);
    try { await submit(offer); } finally { setSubmitting(false); }
  }

  return <section className="panel offer-panel">
    <h2>{ui.offer}</h2>
    <p className="muted">{ui.offerLocked}</p>
    <div className={'offer-confirmation' + (view.self?.accepted ? ' accepted' : '')} role="status">
      {accepted ? text(accepted.quantity === 1 ? 'acceptedOne' : 'accepted', { buyer: ui[accepted.buyer], quantity: accepted.quantity, price: accepted.price }) :
        view.self?.accepted ? ui.passAccepted : ui.noOffer}
    </div>
    <form onSubmit={event => { event.preventDefault(); void send({ buyer, quantity, price }); }}>
      <fieldset disabled={blocked}>
        <legend>{ui.chooseBuyer}</legend>
        <div className="buyer-picker">{buyers.map(option => <label key={option}>
          <input type="radio" name="buyer" value={option} checked={buyer === option} onChange={() => pickBuyer(option)} />
          <span>{ui[option]}</span>
        </label>)}</div>
        <div className="form-grid">
          <label>{ui.quantity}<select aria-label={ui.quantity} value={quantity} onChange={event => setQuantity(Number(event.target.value))}>
            {[1, 2, 3].map(value => <option key={value} value={value}>{number(value)}</option>)}
          </select></label>
          <label>{ui.price}<select aria-label={ui.price} value={price} onChange={event => setPrice(Number(event.target.value))}>
            {priceChoices.map(value => <option key={value} value={value}>{number(value)}</option>)}
          </select></label>
        </div>
        <p className="fee-hint">{text('feeHint', { fee: quantity * feePerCrate })}</p>
        <div className="actions">
          <button type="submit" className="primary">{accepted ? ui.replaceOffer : ui.sendOffer}</button>
          <button type="button" onClick={() => void send(null)}>{accepted ? ui.withdraw : ui.pass}</button>
        </div>
      </fieldset>
    </form>
  </section>;
}

export function Standings({ view, strings }: { view: View; strings: Strings }) {
  const { ui, number } = strings;
  return <section className="panel standings">
    <h2 className={view.phase === 'finished' ? 'sr-only' : undefined}>{ui.standings}</h2>
    <table>
      <thead><tr><th scope="col">{ui.rank}</th><th scope="col">{ui.trader}</th><th scope="col">{ui.total}</th><th scope="col">{ui.filled}</th></tr></thead>
      <tbody>{view.standings.map(row => {
        const seat = view.seats.find(item => item.id === row.id)!;
        return <tr key={row.id} className={row.id === view.self?.id ? 'own-row' : undefined}>
          <td>{number(row.rank)}</td><th scope="row">{seat.name}{seat.frozen && <small>{ui.frozen}</small>}</th>
          <td className={row.score < 0 ? 'negative' : undefined}>{number(row.score)}</td>
          <td>{number(row.filled)}</td>
        </tr>;
      })}</tbody>
    </table>
  </section>;
}

export function SettlementTable({ settlement, view, strings }: { settlement: Settlement; view: View; strings: Strings }) {
  const { ui, number, text } = strings;
  return <section className="panel settlement">
    <h2>{text('dayShort', { day: settlement.day })} <span>{ui.latest}</span></h2>
    <table>
      <thead><tr><th scope="col">{ui.trader}</th><th scope="col">{ui.buyer}</th><th scope="col">{ui.price}</th>
        <th scope="col">{ui.offered}</th><th scope="col">{ui.filled}</th><th scope="col">{ui.fee}</th><th scope="col">{ui.profit}</th></tr></thead>
      <tbody>{settlement.fills.map(row => <tr key={row.id} className={row.id === view.self?.id ? 'own-row' : undefined}>
        <th scope="row">{seatName(view, row.id)}</th>
        <td data-label={ui.buyer}>{row.offer ? ui[row.offer.buyer] : ui.pass}</td>
        <td data-label={ui.price}>{row.offer ? number(row.offer.price) : '–'}</td>
        <td data-label={ui.offered}>{number(row.offer?.quantity ?? 0)}</td>
        <td data-label={ui.filled}>{number(row.filled)}</td>
        <td data-label={ui.fee}>{number(row.fee)}</td>
        <td data-label={ui.profit} className={row.profit < 0 ? 'negative' : row.profit > 0 ? 'positive' : undefined}>{number(row.profit)}</td>
      </tr>)}</tbody>
    </table>
  </section>;
}
