import { days, marketTerms, standingsFor, type Match, type Seat, type Selection } from '../engine/game';
import type { Access, Language } from './protocol';

export type RoomModel = {
  code: string;
  seats: Seat[];
  language: Language;
  allowAgents: boolean;
  match: Match | null;
  publicRevision: number;
  choiceRevisions: Record<string, number>;
};

export function project(room: RoomModel, access: Access) {
  const { match } = room;
  const seatId = access.role === 'player' ? access.seatId : undefined;
  const ownSeat = seatId ? room.seats.find(seat => seat.id === seatId) : undefined;
  const ownRevision = ownSeat ? room.choiceRevisions[ownSeat.id] ?? 0 : 0;
  const ownChoice = ownSeat && match?.phase === 'offer' ? match.choices[ownSeat.id] : undefined;
  return {
    code: room.code,
    role: access.role,
    revision: room.publicRevision + '/' + ownRevision,
    language: room.language,
    allowAgents: room.allowAgents,
    seats: room.seats,
    phase: match?.phase ?? 'lobby',
    day: match?.day ?? 0,
    days: days.length,
    priority: match?.priority ?? [],
    schedule: match ? days.map((_, index) => marketTerms(match.priority, index + 1)) : [],
    terms: match ? marketTerms(match.priority, match.day) : [],
    deadline: match?.deadline ?? null,
    standings: match?.settlements.at(-1)?.standings ?? standingsFor(room.seats, []),
    settlements: match?.settlements ?? [],
    self: ownSeat ? {
      id: ownSeat.id, accepted: ownChoice !== undefined, offer: (ownChoice ?? null) as Selection,
    } : null,
  };
}

export type View = ReturnType<typeof project>;
