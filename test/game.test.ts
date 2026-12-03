import { describe, expect, it } from 'vitest';
import { allocate, exportMatch, freezeSeat, marketTerms, maxGameMs, nextPhase, offerMs, recordChoice,
  replaySettlements, revealMs, startMatch, standingsFor, type Seat, type Selection } from '../src/engine/game';
import { project, type RoomModel } from '../src/shared/projection';

const seats: Seat[] = ['Ada', 'Béla', 'Csilla', 'Dani'].map((name, index) => ({
  id: String(index), name, kind: 'human', frozen: false,
}));
const at = 100_000;

describe('market rules', () => {
  it('fills cheaper offers and keeps each seller’s price', () => {
    const choices: Record<string, Selection> = {
      0: { buyer: 'ferry', quantity: 3, price: 3 }, 1: { buyer: 'ferry', quantity: 3, price: 5 },
      2: { buyer: 'hotel', quantity: 2, price: 9 }, 3: null,
    };
    const fills = allocate(marketTerms(['0', '1', '2', '3'], 1), choices, seats);
    expect(fills.map(({ id, filled, fee, profit }) => [id, filled, fee, profit])).toEqual([
      ['0', 3, 6, 3], ['1', 2, 6, 4], ['2', 2, 4, 14], ['3', 0, 0, 0],
    ]);
  });

  it('cycles one crate at a time at the same price and charges a fee for every crate', () => {
    const fills = allocate(marketTerms(['1', '0', '2', '3'], 1), {
      0: { buyer: 'ferry', quantity: 3, price: 5 }, 1: { buyer: 'ferry', quantity: 3, price: 5 },
      2: { buyer: 'ferry', quantity: 2, price: 3 }, 3: { buyer: 'ferry', quantity: 3, price: 6 },
    }, seats);
    expect(fills.map(({ id, filled, profit }) => [id, filled, profit])).toEqual([
      ['2', 2, 2], ['1', 2, 4], ['0', 1, -1], ['3', 0, -6],
    ]);
  });

  it('breaks equal scores by fills and shares places on exact ties', () => {
    const rows = [7, 7, 6, 4].map((filled, id) => ({ id: String(id), profit: 20, filled, offer: null, fee: 0 }));
    const standings = standingsFor(seats, [{ day: 1, terms: [], fills: rows, standings: [] }]);
    expect(standings.map(row => row.rank)).toEqual([1, 1, 3, 4]);
  });

  it('rotates both priorities on the published schedule', () => {
    const priority = ['0', '1', '2', '3'];
    expect(marketTerms(priority, 4)).toEqual([
      { buyer: 'ferry', capacity: 4, cap: 6, priority: ['3', '0', '1', '2'] },
      { buyer: 'hotel', capacity: 4, cap: 8, priority: ['1', '2', '3', '0'] },
    ]);
  });

  it('ends a normal game exactly at the fifth reveal', () => {
    let game = startMatch(seats, 1, at);
    expect(nextPhase(game, at + offerMs - 1)).toBe(game);
    while (game.deadline !== null) game = nextPhase(game, game.deadline);
    expect(game.settlements).toHaveLength(5);
    expect(game.transitions.at(-1)).toEqual({ phase: 'finished', day: 5, at: at + 260_000 });
    expect(nextPhase(game, at + maxGameMs)).toBe(game);
  });

  it('settles an interrupted offer and does not settle a second time during a capped recap', () => {
    const game = recordChoice(startMatch(seats, 1, at), '0', { buyer: 'hotel', quantity: 1, price: 9 });
    const cutoff = at + 3_000;
    const interrupted = nextPhase({ ...game, deadline: cutoff, hardDeadline: cutoff }, cutoff);
    expect(interrupted.phase).toBe('finished');
    expect(interrupted.settlements[0]?.fills[0]?.profit).toBe(7);
    const recap = nextPhase(game, game.deadline!);
    const recapCutoff = at + offerMs + 1;
    const recapFinish = nextPhase({ ...recap, deadline: recapCutoff, hardDeadline: recapCutoff }, recapCutoff);
    expect(recapFinish.settlements).toEqual(recap.settlements);
  });

  it('keeps a frozen seat’s current offer and passes on subsequent days', () => {
    let game = recordChoice(startMatch(seats, 1, at), '0', { buyer: 'hotel', quantity: 1, price: 9 });
    game = freezeSeat(game, '0');
    game = nextPhase(game, at + offerMs);
    expect(game.settlements[0]?.fills.find(row => row.id === '0')?.filled).toBe(1);
    game = nextPhase(game, at + offerMs + revealMs);
    game = nextPhase(game, at + offerMs * 2 + revealMs);
    expect(game.settlements[1]?.fills.find(row => row.id === '0')?.offer).toBeNull();
  });

  it.each([0, 42, 0xffffffff])('is deterministic and replayable at full capacity (seed %s)', seed => {
    const bots: Seat[] = Array.from({ length: 10 }, (_, index) => ({
      id: String(index), name: String(index), kind: index ? 'bot' : 'human', frozen: false,
    }));
    const play = () => {
      let game = startMatch(bots, seed, at);
      while (game.deadline !== null) game = nextPhase(game, game.deadline);
      return exportMatch(game);
    };
    const run = play();
    expect(JSON.stringify(run)).toBe(JSON.stringify(play()));
    expect(JSON.stringify(replaySettlements(run))).toBe(JSON.stringify(run.settlements));
    expect(new Set(run.settlements.at(-1)?.standings.map(row => row.score)).size).toBeGreaterThan(1);
  });
});

describe('viewer projection', () => {
  it('shows only the actor a private edit and keeps revisions identical for other roles', () => {
    const room: RoomModel = { code: 'QWERT', seats, language: 'en', allowAgents: false,
      match: null, publicRevision: 1, choiceRevisions: {} };
    expect(project(room, { role: 'host' }).phase).toBe('lobby');
    expect(project(room, { role: 'player', seatId: 'absent' }).self).toBeNull();
    room.match = startMatch(seats, 123, at);
    const before = structuredClone(room);
    const offer = { buyer: 'hotel', quantity: 3, price: 9 } as const;
    room.match = recordChoice(room.match, '0', offer);
    room.choiceRevisions['0'] = 1;
    expect(project(room, { role: 'player', seatId: '0' }).self).toEqual({ id: '0', accepted: true, offer });
    expect(project(room, { role: 'player', seatId: '0' }).revision).toBe('1/1');
    for (const access of [{ role: 'host' }, { role: 'spectator' }, { role: 'tv' }, { role: 'player', seatId: '1' }] as const) {
      expect(project(room, access)).toEqual(project(before, access));
      expect(project(room, access)).not.toHaveProperty('seed');
    }
    room.match = recordChoice(room.match, '0', null);
    expect(project(room, { role: 'player', seatId: '0' }).self).toEqual({ id: '0', accepted: true, offer: null });
    room.match = nextPhase(recordChoice(room.match, '0', offer), at + offerMs);
    expect(project(room, { role: 'host' }).settlements[0]?.fills[0]?.offer).toEqual(offer);
    expect(project(room, { role: 'player', seatId: '0' }).self?.accepted).toBe(false);
  });
});
