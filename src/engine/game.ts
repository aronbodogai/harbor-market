export const buyers = ['ferry', 'hotel'] as const;
export type Buyer = typeof buyers[number];
export type Offer = { buyer: Buyer; quantity: number; price: number };
export type Selection = Offer | null;
export type Seat = { id: string; name: string; kind: 'human' | 'agent' | 'bot'; frozen: boolean };
export type Terms = { buyer: Buyer; capacity: number; cap: number; priority: string[] };
export type Standing = { id: string; score: number; filled: number; rank: number };
export type Fill = { id: string; offer: Selection; filled: number; fee: number; profit: number };
export type Settlement = { day: number; terms: Terms[]; fills: Fill[]; standings: Standing[] };
export type Transition = { phase: 'offer' | 'reveal' | 'finished'; day: number; at: number };

export const feePerCrate = 2;
export const minAsk = 3;
export const minSeats = 4;
export const maxSeats = 10;
export const offerMs = 40_000;
export const revealMs = 15_000;
export const maxGameMs = 15 * 60_000;
export const days = [
  { ferry: [1, 6], hotel: [1, 9] },
  { ferry: [2, 7], hotel: [0, 8] },
  { ferry: [3, 5], hotel: [1, 9] },
  { ferry: [0, 6], hotel: [2, 8] },
  { ferry: [2, 7], hotel: [1, 9] },
] as const;

export type Match = {
  seed: number;
  phase: Transition['phase'];
  day: number;
  priority: string[];
  seats: Seat[];
  deadline: number | null;
  hardDeadline: number;
  choices: Record<string, Selection>;
  settlements: Settlement[];
  transitions: Transition[];
};

export type Replay = {
  format: 'harbor-market-game-v1';
  seed: number;
  seats: Seat[];
  transitions: Transition[];
  settlements: Settlement[];
};

function random(seed: number) {
  let state = seed >>> 0;
  return (range: number) => {
    const limit = 0x100000000 - 0x100000000 % range;
    let value: number;
    do {
      state = (state + 0x9e3779b9) >>> 0;
      value = state;
      value = Math.imul(value ^ (value >>> 16), 0x21f0aaad);
      value = Math.imul(value ^ (value >>> 15), 0x735a2d97);
      value = (value ^ (value >>> 15)) >>> 0;
    } while (value >= limit);
    return value % range;
  };
}

function botChoice(seed: number, seatIndex: number, day: number, terms: Terms[]): Offer {
  const stream = random(seed ^ Math.imul(seatIndex + 1, 0x27d4eb2d) ^ Math.imul(day, 0x85ebca6b));
  const term = terms[stream(terms.length)]!;
  return { buyer: term.buyer, quantity: 1 + stream(3), price: minAsk + stream(term.cap - minAsk + 1) };
}

export function startMatch(seats: Seat[], seed: number, at: number): Match {
  const priority = seats.map(seat => seat.id);
  const next = random(seed);
  for (let index = priority.length - 1; index > 0; index--) {
    const swap = next(index + 1);
    [priority[index], priority[swap]] = [priority[swap]!, priority[index]!];
  }
  return {
    seed, priority, seats, phase: 'offer', day: 1, deadline: at + offerMs,
    hardDeadline: at + maxGameMs, choices: {}, settlements: [],
    transitions: [{ phase: 'offer', day: 1, at }],
  };
}

export function marketTerms(priority: string[], day: number): Terms[] {
  const size = priority.length;
  const schedule = days[day - 1]!;
  return buyers.map(buyer => {
    const ferry = buyer === 'ferry';
    const offset = (day - 1 + (ferry ? 0 : Math.floor(size / 2))) % size;
    const [bonus, cap] = schedule[buyer];
    return { buyer, cap, capacity: (ferry ? size : Math.ceil(size / 2)) + bonus,
      priority: [...priority.slice(offset), ...priority.slice(0, offset)] };
  });
}

export function recordChoice(match: Match, id: string, selection: Selection): Match {
  return { ...match, choices: { ...match.choices, [id]: selection } };
}

export function freezeSeat(match: Match, id: string): Match {
  return { ...match, seats: match.seats.map(seat => seat.id === id ? { ...seat, frozen: true } : seat) };
}

export function standingsFor(seats: Seat[], rounds: Settlement[]): Standing[] {
  const ordered = seats.map(seat => {
    let score = 0;
    let filled = 0;
    for (const round of rounds) {
      const row = round.fills.find(fill => fill.id === seat.id)!;
      score += row.profit;
      filled += row.filled;
    }
    return { id: seat.id, score, filled };
  }).sort((a, b) => b.score - a.score || b.filled - a.filled);
  let rank = 1;
  return ordered.map((entry, index) => {
    const previous = ordered[index - 1];
    if (previous && (previous.score !== entry.score || previous.filled !== entry.filled)) rank = index + 1;
    return { ...entry, rank };
  });
}

export function allocate(terms: Terms[], selections: Record<string, Selection>, seats: Seat[]): Fill[] {
  const fills: Fill[] = [];
  for (const term of terms) {
    let remaining = term.capacity;
    for (let price = minAsk; price <= term.cap; price++) {
      const tier = term.priority.flatMap(id => {
        const offer = selections[id];
        return offer?.buyer === term.buyer && offer.price === price ? [{ id, offer, filled: 0 }] : [];
      });
      for (let crate = 0; crate < 3 && remaining > 0; crate++) {
        for (const row of tier) {
          if (remaining > 0 && row.offer.quantity > crate) {
            row.filled++;
            remaining--;
          }
        }
      }
      for (const row of tier) {
        const fee = feePerCrate * row.offer.quantity;
        fills.push({ ...row, fee, profit: row.filled * row.offer.price - fee });
      }
    }
  }
  for (const seat of seats) {
    if (!selections[seat.id]) fills.push({ id: seat.id, offer: null, filled: 0, fee: 0, profit: 0 });
  }
  return fills;
}

export function settle(match: Match, choices: Record<string, Selection> = match.choices): Settlement {
  const terms = marketTerms(match.priority, match.day);
  const selections = { ...choices };
  for (const [index, seat] of match.seats.entries()) {
    if (seat.kind === 'bot' && !seat.frozen && !Object.hasOwn(selections, seat.id)) {
      selections[seat.id] = botChoice(match.seed, index, match.day, terms);
    }
  }
  const settlement: Settlement = {
    day: match.day, terms, fills: allocate(terms, selections, match.seats), standings: [],
  };
  return { ...settlement, standings: standingsFor(match.seats, [...match.settlements, settlement]) };
}

export function nextPhase(match: Match, at: number): Match {
  if (match.deadline === null || at < match.deadline) return match;
  const boundary = match.deadline;
  const settlements = match.phase === 'offer' ? [...match.settlements, settle(match)] : match.settlements;
  const finished = boundary >= match.hardDeadline || settlements.length === days.length;
  const phase = finished ? 'finished' : match.phase === 'offer' ? 'reveal' : 'offer';
  const day = phase === 'offer' ? match.day + 1 : match.day;
  const deadline = finished ? null : Math.min(match.hardDeadline, boundary + (phase === 'offer' ? offerMs : revealMs));
  return {
    ...match, phase, day, deadline, settlements, choices: {},
    transitions: [...match.transitions, { phase, day, at: boundary }],
  };
}

export function exportMatch(match: Match): Replay {
  return {
    format: 'harbor-market-game-v1', seed: match.seed, seats: match.seats,
    transitions: match.transitions, settlements: match.settlements,
  };
}

export function replaySettlements(replay: Replay): Settlement[] {
  const first = replay.transitions[0]!;
  let match = startMatch(replay.seats, replay.seed, first.at);
  for (const recorded of replay.settlements) {
    match = { ...match, day: recorded.day };
    const selections = Object.fromEntries(recorded.fills.map(row => [row.id, row.offer]));
    match = { ...match, settlements: [...match.settlements, settle(match, selections)] };
  }
  return match.settlements;
}
