import { z } from 'zod';
import { buyers, type Replay } from '../engine/game';
import type { View } from './projection';

export const language = z.enum(['en', 'hu']);
export type Language = z.infer<typeof language>;
export const displayName = z.string().trim().min(1).max(28).regex(/^[^\p{Cc}\p{Cf}]+$/u);
export const roomCode = z.string().trim().toUpperCase().regex(/^[A-HJ-NP-Z2-9]{5}$/);
export const token = z.string().regex(/^[0-9a-f]{32}$/);
export const pairCode = z.string().trim().regex(/^[0-9]{6}$/);
export const seq = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
export const day = z.number().int().min(1).max(5);
export const revision = z.string().regex(/^[0-9]+\/[0-9]+$/);
export const offer = z.object({
  buyer: z.enum(buyers), quantity: z.number().int().min(1).max(3),
  price: z.number().int().min(3).max(9),
}).strict();

export const createInput = z.object({ language: language.default('en'), allowAgents: z.boolean().default(false),
  name: displayName.optional() }).strict();
export const joinInput = z.object({ room: roomCode, name: displayName }).strict();
export const watchInput = z.object({ room: roomCode }).strict();
export const pairInput = z.object({ code: pairCode }).strict();
export const credentials = z.object({ room: roomCode, token }).strict();
export type Credentials = z.infer<typeof credentials>;
export type Role = 'host' | 'player' | 'spectator' | 'tv';
export type Access = { role: Role; seatId?: string };
export type Admission = Credentials & { seatId?: string; playerToken?: string };

const actionBase = z.object({ seq });
export const actions = {
  start: actionBase.strict(),
  add_bot: actionBase.extend({ name: displayName.optional() }).strict(),
  remove_seat: actionBase.extend({ seatId: z.string().uuid() }).strict(),
  settings: actionBase.extend({ language, allowAgents: z.boolean() }).strict(),
  pair_tv: actionBase.strict(),
  choose: actionBase.extend({ day, offer: offer.nullable() }).strict(),
  export_game: actionBase.strict(),
};
export const action = z.discriminatedUnion('type', [
  actions.start.extend({ type: z.literal('start') }),
  actions.add_bot.extend({ type: z.literal('add_bot') }),
  actions.remove_seat.extend({ type: z.literal('remove_seat') }),
  actions.settings.extend({ type: z.literal('settings') }),
  actions.pair_tv.extend({ type: z.literal('pair_tv') }),
  actions.choose.extend({ type: z.literal('choose') }),
  actions.export_game.extend({ type: z.literal('export_game') }),
]);
export type Action = z.infer<typeof action>;
export const clientMessage = z.union([z.object({ type: z.literal('auth'), token }).strict(), action]);

export const errorCodes = ['BAD_INPUT', 'INVALID_NAME', 'ROOM_MISSING', 'ROOM_FULL', 'ROOM_LOCKED',
  'DUPLICATE_NAME', 'UNAUTHORIZED', 'AGENTS_DISABLED', 'WRONG_PHASE', 'DAY_CLOSED', 'PRICE_CAP', 'TOO_FEW_SEATS',
  'HUMAN_REQUIRED', 'SEAT_MISSING', 'PAIR_EXPIRED', 'TV_FULL', 'SPECTATORS_FULL', 'RATE_LIMIT', 'ROOM_LIMIT',
  'ROOM_CLOSED', 'ALREADY_APPLIED', 'NOT_FINISHED', 'CONNECTION_LOST', 'INTERNAL'] as const;
export type ErrorCode = typeof errorCodes[number];
export type Failure = { type: 'error'; code: ErrorCode; seq?: number; params?: Record<string, number | string> };
export type Ack = { type: 'ack'; seq: number; view: View; serverTime: number;
  pair?: { code: string; expires: number }; replay?: Replay };
export type Snapshot = { type: 'view'; view: View; serverTime: number };
export type ServerMessage = Failure | Ack | Snapshot;
