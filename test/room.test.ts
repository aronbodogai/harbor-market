import { env } from 'cloudflare:workers';
import { evictDurableObject, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import worker from '../src/worker';
import type { Env } from '../src/worker/env';
import type { Admission, ServerMessage, Snapshot } from '../src/shared/protocol';
import { replaySettlements } from '../src/engine/game';

const bindings = env as Env;

const origin = 'http://harbor.test';

function request(path: string, data?: object, headers?: HeadersInit) {
  return worker.fetch(new Request(origin + path, {
    method: data ? 'POST' : 'GET', body: data ? JSON.stringify(data) : undefined, headers,
  }), bindings);
}

async function post(path: string, data: object, actor: string): Promise<Admission> {
  const response = await request(path, data, { 'CF-Connecting-IP': actor });
  const result = await response.json();
  expect(response.status, JSON.stringify(result)).toBe(201);
  return result as Admission;
}

async function socket(room: string, token: string) {
  const response = await request('/api/rooms/' + room + '/socket', undefined, { Upgrade: 'websocket' });
  expect(response.status).toBe(101);
  const ws = response.webSocket!;
  const frames: ServerMessage[] = [];
  let waiter: ((frame: ServerMessage) => void) | null = null;
  ws.addEventListener('message', event => {
    const frame = JSON.parse(String(event.data)) as ServerMessage;
    frames.push(frame);
    waiter?.(frame);
  });
  ws.accept();
  function send(message: object): Promise<ServerMessage> {
    return new Promise(resolve => {
      waiter = frame => { waiter = null; resolve(frame); };
      ws.send(JSON.stringify(message));
    });
  }
  expect(await send({ type: 'auth', token })).toMatchObject({ type: 'view' });
  return { ws, frames, send };
}

async function reachAlarm(room: string) {
  const stub = bindings.ROOMS.getByName(room);
  await runInDurableObject(stub, async (_, state) => {
    const row = state.storage.sql.exec<{ value: string }>('SELECT value FROM snapshot WHERE id=1').one();
    const snapshot = JSON.parse(row.value);
    snapshot.match.deadline = Date.now() - 1;
    state.storage.sql.exec('UPDATE snapshot SET value=? WHERE id=1', JSON.stringify(snapshot));
  });
  expect(await runDurableObjectAlarm(stub)).toBe(true);
}

describe('room runtime', () => {
  it('keeps edits private, backs acknowledgments with storage, resumes sockets, and replays settlement', async () => {
    const actor = crypto.randomUUID();
    const { room, token, playerToken } = await post('/api/rooms', { name: 'Owner', language: 'hu' }, actor);
    const second = await post('/api/join', { room, name: 'Other' }, actor);
    const watch = await post('/api/watch', { room }, actor);
    const [host, player, other, spectator] = await Promise.all([
      socket(room, token), socket(room, playerToken!), socket(room, second.token), socket(room, watch.token),
    ]);
    const sockets = [host, player, other, spectator];
    try {
      expect(await host.send({ type: 'start', seq: 1 })).toMatchObject({ type: 'error', code: 'TOO_FEW_SEATS' });
      for (let seq = 2; seq <= 3; seq++) {
        expect(await host.send({ type: 'add_bot', seq })).toMatchObject({ type: 'ack' });
      }
      const started = await host.send({ type: 'start', seq: 4 });
      expect(started).toMatchObject({ type: 'ack', view: { phase: 'offer', day: 1, language: 'hu' } });
      await new Promise(resolve => setTimeout(resolve, 10));
      const publicCounts = [host, other, spectator].map(peer => peer.frames.length);
      const offer = { buyer: 'hotel', quantity: 3, price: 9 };
      expect(await player.send({ type: 'choose', day: 1, offer, seq: 1 })).toMatchObject({
        type: 'ack', view: { self: { accepted: true, offer } },
      });
      expect(await player.send({ type: 'choose', day: 1, offer, seq: 1 })).toMatchObject({ type: 'error', code: 'ALREADY_APPLIED' });
      expect(await player.send({ type: 'choose', day: 1, offer: { ...offer, buyer: 'ferry' }, seq: 2 }))
        .toMatchObject({ type: 'error', code: 'PRICE_CAP' });
      await new Promise(resolve => setTimeout(resolve, 10));
      expect([host, other, spectator].map(peer => peer.frames.length)).toEqual(publicCounts);
      await evictDurableObject(bindings.ROOMS.getByName(room));
      const restored = await player.send({ type: 'auth', token: playerToken });
      expect(restored).toMatchObject({ type: 'view', view: { self: { offer } } });
      await reachAlarm(room);
      const revealed = await player.send({ type: 'auth', token: playerToken });
      expect(revealed).toMatchObject({ type: 'view', view: { phase: 'reveal', day: 1 } });
      if (revealed.type === 'view') expect(revealed.view.settlements[0]?.fills.some(fill => fill.offer?.price === 9)).toBe(true);
      for (let transition = 0; transition < 8; transition++) await reachAlarm(room);
      const final = await host.send({ type: 'export_game', seq: 5 });
      expect(final).toMatchObject({ type: 'ack', view: { phase: 'finished', day: 5 } });
      if (final.type === 'ack' && final.replay) {
        expect(replaySettlements(final.replay)).toEqual(final.replay.settlements);
        expect(JSON.stringify(final.replay)).not.toMatch(/choiceRevisions|submittedAt|sequences|token/i);
      } else {
        expect.unreachable('Finished room did not return a replay');
      }
    } finally {
      for (const peer of sockets) peer.ws.close();
    }
  });

  it('validates input and limits socket messages', async () => {
    const invalid = await request('/api/join', { room: [], name: false });
    expect(await invalid.json()).toMatchObject({ code: 'BAD_INPUT' });

    const actor = crypto.randomUUID();
    const host = await post('/api/rooms', {}, actor);
    const peer = await socket(host.room, host.token);
    try {
      for (let index = 0; index < 23; index++) peer.ws.send('bad json');
      await new Promise(resolve => setTimeout(resolve, 120));
      expect(peer.frames.filter(frame => frame.type === 'error' && frame.code === 'BAD_INPUT')).toHaveLength(19);
      expect(peer.frames.filter(frame => frame.type === 'error' && frame.code === 'RATE_LIMIT')).toHaveLength(4);
    } finally {
      peer.ws.close();
    }
  });

  it('timestamps unchanged MCP waits at the time of the reply', async () => {
    const actor = crypto.randomUUID();
    const { room, token } = await post('/api/rooms', {}, actor);
    async function call(name: string, args: object) {
      const response = await request('/mcp', {
        jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args },
      }, { 'CF-Connecting-IP': actor, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' });
      expect(response.status).toBe(200);
      const message = await response.json<{ result: { structuredContent: Snapshot & { timedOut?: boolean } } }>();
      return message.result.structuredContent;
    }
    const before = await call('get_state', { room, token });
    const after = await call('wait_for_change', { room, token, after: before.view.revision, timeoutMs: 400 });
    expect(after.timedOut).toBe(true);
    expect(after.view).toEqual(before.view);
    expect(Date.now() - after.serverTime).toBeLessThan(150);
  });

  it('enforces a rolling limit and a maximum of three open rooms', async () => {
    const actor = crypto.randomUUID();
    const headers = { 'CF-Connecting-IP': actor };
    for (let attempt = 0; attempt < 3; attempt++) expect((await request('/api/rooms', {}, headers)).status).toBe(201);
    expect(await (await request('/api/rooms', {}, headers)).json()).toMatchObject({ code: 'ROOM_LIMIT' });
    for (let attempt = 4; attempt < 10; attempt++) await request('/api/rooms', {}, headers);
    expect(await (await request('/api/rooms', {}, headers)).json()).toMatchObject({ code: 'RATE_LIMIT' });
  });
});
