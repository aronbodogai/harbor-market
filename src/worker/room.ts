import { DurableObject } from 'cloudflare:workers';
import { freezeSeat, maxSeats, minSeats, startMatch, recordChoice, nextPhase, marketTerms, exportMatch, type Seat } from '../engine/game';
import { project, type RoomModel } from '../shared/projection';
import { clientMessage, type Access, type Ack, type Action, type Admission, type ErrorCode, type Failure,
  type Language, type Role, type Snapshot } from '../shared/protocol';
import { failure, hash, issueToken, lobbyIdleMs, pairMs, resultIdleMs, secureNumber } from './security';
import type { Env } from './env';

type StoredRoom = RoomModel & {
  expires: number;
  ownerKey: string;
  access: Record<string, Access>;
  sequences: Record<string, number>;
};
type Attachment = { key?: string; hits: number[] };
type Result = Admission | Failure;

export class Room extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const sql = ctx.storage.sql;
    sql.exec('CREATE TABLE IF NOT EXISTS snapshot (id INTEGER PRIMARY KEY CHECK(id = 1), value TEXT)');
    sql.exec('CREATE TABLE IF NOT EXISTS actions (id INTEGER PRIMARY KEY AUTOINCREMENT, value TEXT)');
  }

  private read(): StoredRoom | null {
    const row = this.ctx.storage.sql.exec<{ value: string }>('SELECT value FROM snapshot WHERE id = 1').toArray()[0];
    return row ? JSON.parse(row.value) as StoredRoom : null;
  }

  private save(room: StoredRoom, event: object) {
    this.ctx.storage.transactionSync(() => {
      this.ctx.storage.sql.exec('INSERT OR REPLACE INTO snapshot VALUES (1, ?)', JSON.stringify(room));
      this.ctx.storage.sql.exec('INSERT INTO actions (value) VALUES (?)', JSON.stringify(event));
    });
  }

  private async schedule(room: StoredRoom) {
    await this.ctx.storage.setAlarm(room.match?.deadline ?? room.expires);
  }

  private log(room: StoredRoom, event: string) {
    console.log(JSON.stringify({ room: room.code, day: room.match?.day ?? 0, event }));
  }

  private async extend(room: StoredRoom) {
    await this.schedule(room);
    if (room.match?.phase === 'finished') {
      await this.env.KEYS.getByName(room.ownerKey).releaseRoom(room.code);
    } else {
      await this.env.KEYS.getByName(room.ownerKey).extendRoom(room.code, room.match?.hardDeadline ?? room.expires);
    }
  }

  async create(code: string, ownerKey: string, language: Language, allowAgents: boolean, name?: string): Promise<Result | null> {
    const token = issueToken();
    const playerToken = name ? issueToken() : undefined;
    const hostKey = await hash(token);
    const playerKey = playerToken ? await hash(playerToken) : undefined;
    if (this.read()) return null;

    const room: StoredRoom = { code, ownerKey, language, allowAgents, seats: [], access: { [hostKey]: { role: 'host' } },
      sequences: {}, match: null, publicRevision: 1, choiceRevisions: {}, expires: Date.now() + lobbyIdleMs };
    let seatId: string | undefined;
    if (name && playerKey) {
      const seat = this.seat(name, 'human');
      room.seats.push(seat);
      seatId = seat.id;
      room.access[playerKey] = { role: 'player', seatId };
    }
    this.save(room, { type: 'create' });
    await this.schedule(room);
    this.log(room, 'create');
    return { room: code, token, playerToken, seatId };
  }

  private seat(name: string, kind: Seat['kind']): Seat {
    return { id: crypto.randomUUID(), name, kind, frozen: false };
  }

  private duplicate(room: StoredRoom, name: string) {
    return room.seats.some(seat => seat.name.normalize('NFKC').toLowerCase() === name.normalize('NFKC').toLowerCase());
  }

  async admit(role: Exclude<Role, 'host'>, kind: 'human' | 'agent', name?: string): Promise<Result> {
    const token = issueToken();
    const key = await hash(token);
    const now = Date.now();
    const room = this.read();
    if (!room || room.expires <= now) return failure('ROOM_MISSING');
    const activeCount = Object.values(room.access).filter(access => access.role === role).length;
    let seatId: string | undefined;
    if (role === 'player') {
      if (room.match) return failure('ROOM_LOCKED');
      if (kind === 'agent' && !room.allowAgents) return failure('AGENTS_DISABLED');
      if (room.seats.length >= maxSeats) return failure('ROOM_FULL');
      if (!name) return failure('INVALID_NAME');
      if (this.duplicate(room, name)) return failure('DUPLICATE_NAME');
      const seat = this.seat(name, kind);
      room.seats.push(seat);
      seatId = seat.id;
    }
    if (role === 'spectator' && activeCount >= 8) return failure('SPECTATORS_FULL');
    if (role === 'tv' && activeCount >= 4) return failure('TV_FULL');
    room.access[key] = { role, seatId };
    if (!room.match) room.expires = now + lobbyIdleMs;
    if (role === 'player') room.publicRevision++;
    this.save(room, { type: 'admit', role, seatId });
    if (role === 'player') this.broadcast(room);
    if (!room.match) await this.extend(room);
    return { room: room.code, token, seatId };
  }

  async fetch(request: Request) {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response(null, { status: 426 });
    const room = await this.advance(Date.now());
    if (!room) return Response.json(failure('ROOM_MISSING'), { status: 404 });
    if (this.ctx.getWebSockets().length >= 100) return Response.json(failure('RATE_LIMIT'), { status: 429 });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment({ hits: [] } satisfies Attachment);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  private send(socket: WebSocket, message: Ack | Failure | Snapshot) {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  }

  private snapshot(room: StoredRoom, access: Access): Snapshot {
    return { type: 'view', view: project(room, access), serverTime: Date.now() };
  }

  private broadcast(room: StoredRoom, toSeat?: string, except?: WebSocket) {
    for (const socket of this.ctx.getWebSockets()) {
      if (socket === except) continue;
      const key = (socket.deserializeAttachment() as Attachment).key;
      if (!key) continue;
      const access = room.access[key];
      if (!access) {
        this.send(socket, failure('UNAUTHORIZED'));
        socket.close(1008);
      } else if (!toSeat || access.seatId === toSeat) {
        this.send(socket, this.snapshot(room, access));
      }
    }
  }

  private async advance(now: number): Promise<StoredRoom | null> {
    const room = this.read();
    if (!room) return null;
    if (room.match && room.match.deadline !== null && now >= room.match.deadline) {
      const prior = room.match.transitions.length;
      while (room.match.deadline !== null && now >= room.match.deadline) {
        room.match = nextPhase(room.match, now);
        room.publicRevision++;
      }
      if (room.match.phase === 'finished') room.expires = room.match.transitions.at(-1)!.at + resultIdleMs;
      this.save(room, { type: 'phase', transitions: room.match.transitions.slice(prior) });
      const scheduled = this.extend(room);
      this.broadcast(room);
      this.log(room, room.match.phase);
      await scheduled;
    }
    if (room.expires > now || (room.match?.deadline ?? 0) > now) return room;
    for (const socket of this.ctx.getWebSockets()) {
      this.send(socket, failure('ROOM_CLOSED'));
      socket.close(1001);
    }
    this.ctx.storage.sql.exec('DELETE FROM actions; DELETE FROM snapshot;');
    await this.env.KEYS.getByName(room.ownerKey).releaseRoom(room.code);
    this.log(room, 'closed');
    return null;
  }

  async alarm() {
    const room = await this.advance(Date.now());
    if (room) await this.schedule(room);
  }

  async webSocketMessage(socket: WebSocket, payload: string | ArrayBuffer) {
    const now = Date.now();
    const attachment = socket.deserializeAttachment() as Attachment;
    attachment.hits = attachment.hits.filter(at => at > now - 1000);
    if (attachment.hits.length >= 20) return this.send(socket, failure('RATE_LIMIT'));
    attachment.hits.push(now);
    socket.serializeAttachment(attachment);
    let data: unknown;
    try {
      if (typeof payload !== 'string' || payload.length > 4096) throw new Error();
      data = JSON.parse(payload);
    } catch {
      return this.send(socket, failure('BAD_INPUT'));
    }

    const parsed = clientMessage.safeParse(data);
    if (!parsed.success) return this.send(socket, failure('BAD_INPUT'));
    const message = parsed.data;
    const key = message.type === 'auth' ? await hash(message.token) : attachment.key;
    // The alarm is the normal clock. Advance on reads too so a late alarm never extends a deadline.
    const expected = this.read();
    if (expected?.match?.deadline !== null && expected?.match?.deadline !== undefined && expected.match.deadline <= now) {
      await this.advance(now);
    }
    const room = this.read();
    if (!room || (!room.match && room.expires <= now)) return this.send(socket, failure('ROOM_MISSING'));
    const access = key ? room.access[key] : undefined;
    if (!key || !access) {
      this.send(socket, failure('UNAUTHORIZED'));
      socket.close(1008);
      return;
    }
    if (message.type === 'auth') {
      socket.serializeAttachment({ ...attachment, key });
      return this.send(socket, this.snapshot(room, access));
    }
    const result = await this.act(room, access, key, message, now, socket);
    this.send(socket, result);
  }

  webSocketClose(socket: WebSocket) { socket.close(); }
  webSocketError(socket: WebSocket) { socket.close(1011); }

  private async act(room: StoredRoom, access: Access, key: string, action: Action, now: number, socket: WebSocket): Promise<Ack | Failure> {
    const refuse = (code: ErrorCode, params?: Failure['params']) => failure(code, action.seq, params);
    if (action.seq <= (room.sequences[key] ?? 0)) return refuse('ALREADY_APPLIED');
    const isChoice = action.type === 'choose';
    if (access.role !== (isChoice ? 'player' : 'host')) return refuse('UNAUTHORIZED');
    const match = room.match;
    let visible = false;
    let pair: Ack['pair'];
    let replay: Ack['replay'];

    switch (action.type) {
      case 'choose': {
        const seatId = access.seatId!;
        const seat = room.seats.find(item => item.id === seatId);
        if (!seat || seat.frozen) return refuse('UNAUTHORIZED');
        if (match?.phase !== 'offer') return refuse('WRONG_PHASE');
        if (match.day !== action.day || now >= match.deadline!) return refuse('DAY_CLOSED');
        if (action.offer) {
          const cap = marketTerms(match.priority, match.day).find(term => term.buyer === action.offer?.buyer)!.cap;
          if (action.offer.price > cap) return refuse('PRICE_CAP', { cap });
        }
        room.match = recordChoice(match, seatId, action.offer);
        room.choiceRevisions[seatId] = (room.choiceRevisions[seatId] ?? 0) + 1;
        break;
      }
      case 'start':
        if (match) return refuse('WRONG_PHASE');
        if (room.seats.length < minSeats) return refuse('TOO_FEW_SEATS', { min: minSeats });
        if (!room.seats.some(seat => seat.kind === 'human')) return refuse('HUMAN_REQUIRED');
        room.match = startMatch(room.seats, secureNumber(0x100000000), now);
        room.expires = room.match.hardDeadline;
        visible = true;
        break;
      case 'add_bot': {
        if (match) return refuse('WRONG_PHASE');
        if (room.seats.length >= maxSeats) return refuse('ROOM_FULL');
        let index = 1;
        while (this.duplicate(room, 'Bot ' + index)) index++;
        const name = action.name ?? 'Bot ' + index;
        if (this.duplicate(room, name)) return refuse('DUPLICATE_NAME');
        room.seats.push(this.seat(name, 'bot'));
        visible = true;
        break;
      }
      case 'remove_seat': {
        const target = room.seats.find(seat => seat.id === action.seatId);
        if (!target || target.frozen) return refuse('SEAT_MISSING');
        if (match?.phase === 'finished') return refuse('WRONG_PHASE');
        for (const [hashKey, entry] of Object.entries(room.access)) {
          if (entry.seatId === target.id) {
            delete room.access[hashKey];
            delete room.sequences[hashKey];
          }
        }
        if (match) {
          room.match = freezeSeat(match, target.id);
          room.seats = room.match.seats;
        } else {
          room.seats = room.seats.filter(seat => seat.id !== target.id);
        }
        visible = true;
        break;
      }
      case 'settings':
        if (match) return refuse('WRONG_PHASE');
        room.language = action.language;
        room.allowAgents = action.allowAgents;
        visible = true;
        break;
      case 'pair_tv':
        if (Object.values(room.access).filter(entry => entry.role === 'tv').length >= 4) return refuse('TV_FULL');
        break;
      case 'export_game':
        if (match?.phase !== 'finished') return refuse('NOT_FINISHED');
        replay = exportMatch(match);
        break;
    }

    room.sequences[key] = action.seq;
    if (visible) room.publicRevision++;
    if (!room.match) room.expires = now + lobbyIdleMs;
    const event = isChoice ? { type: action.type, seatId: access.seatId, day: action.day, offer: action.offer } :
      { type: action.type, seatId: action.type === 'remove_seat' ? action.seatId : undefined };
    this.save(room, event);
    if (visible) this.broadcast(room, undefined, socket);
    if (isChoice) this.broadcast(room, access.seatId, socket);
    if (!isChoice) this.log(room, action.type);
    if (!room.match || action.type === 'start') await this.extend(room);
    if (action.type === 'pair_tv') pair = await this.pair(room.code, now);
    if (action.type === 'pair_tv' && !pair) return refuse('INTERNAL');
    const current = this.read() ?? room;
    return { type: 'ack', seq: action.seq, view: project(current, access), serverTime: Date.now(), pair, replay };
  }

  private async pair(room: string, now: number): Promise<Ack['pair']> {
    const expires = now + pairMs;
    for (let attempt = 0; attempt < 8; attempt++) {
      const code = String(secureNumber(1_000_000)).padStart(6, '0');
      if (await this.env.KEYS.getByName('tv:' + code).reservePair(room, now, expires)) return { code, expires };
    }
    return undefined;
  }
}
