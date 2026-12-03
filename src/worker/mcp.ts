import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { z } from 'zod';
import { actions, createInput, credentials, joinInput, language, pairInput, revision, seq, watchInput,
  type Action, type Credentials, type Language, type ServerMessage, type Snapshot } from '../shared/protocol';
import { catalogs } from '../shared/i18n';
import { createRoom, enterRoom, pairRoom } from './gateway';
import { failure, hash, readInput } from './security';
import type { Env } from './env';

function output(data: object, locale: Language = 'en') {
  const failed = 'type' in data && data.type === 'error';
  const details = failed && 'code' in data && typeof data.code === 'string' && Object.hasOwn(catalogs[locale].errors, data.code)
    ? Reflect.get(catalogs[locale].errors, data.code) as string : '';
  return { isError: failed, structuredContent: { ...data }, content: [{ type: 'text' as const,
    text: (details ? details + '\n' : '') + JSON.stringify(data) }] };
}

type SocketOptions = { action?: Action; after?: string; timeoutMs?: number; signal?: AbortSignal };

async function exchange(env: Env, auth: Credentials, options: SocketOptions = {}) {
  const response = await env.ROOMS.getByName(auth.room).fetch('https://room.internal/socket', {
    headers: { Upgrade: 'websocket' },
  });
  const socket = response.webSocket;
  if (!socket) return failure(response.status === 404 ? 'ROOM_MISSING' : 'RATE_LIMIT');

  return new Promise<ServerMessage | (Snapshot & { timedOut: true })>(resolve => {
    let last: Snapshot | undefined;
    let sent = false;
    let finished = false;
    const finish = (result: ServerMessage | (Snapshot & { timedOut: true })) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', disconnected);
      socket.close();
      resolve(result);
    };
    const disconnected = () => finish(failure('CONNECTION_LOST'));
    const timer = setTimeout(() => {
      if (last && options.after !== undefined) finish({ ...last, serverTime: Date.now(), timedOut: true });
      else disconnected();
    }, options.timeoutMs ?? 4000);
    socket.addEventListener('message', event => {
      const frame = JSON.parse(String(event.data)) as ServerMessage;
      if (frame.type === 'error' || frame.type === 'ack') return finish(frame);
      last = frame;
      if (options.action) {
        if (!sent) socket.send(JSON.stringify(options.action));
        sent = true;
      } else if (options.after !== frame.view.revision) {
        finish(frame);
      }
    });
    socket.addEventListener('error', disconnected);
    socket.addEventListener('close', disconnected);
    options.signal?.addEventListener('abort', disconnected, { once: true });
    socket.accept();
    if (options.signal?.aborted) disconnected();
    else socket.send(JSON.stringify({ type: 'auth', token: auth.token }));
  });
}

export async function handleMcp(request: Request, env: Env, actor: string, local: boolean) {
  const parsedBody = request.method === 'POST' ? await readInput(request, 16384) : undefined;
  const messages = Array.isArray(parsedBody) ? parsedBody : [parsedBody];
  const calls = messages.filter(message => message && typeof message === 'object' && message.method === 'tools/call').length;
  if (calls && !await env.KEYS.getByName('actor:' + await hash(actor)).allow('tool', Date.now(), calls)) {
    return Response.json({ jsonrpc: '2.0', id: null, error: { code: -32000, message: 'RATE_LIMIT' } },
      { status: 429, headers: { 'Retry-After': '1' } });
  }
  const server = new McpServer({ name: 'harbor-market', version: '0.1.0' },
    { instructions: 'Read get_rules, then create or join a room. Keep your token private. The host starts the game. Use get_state, submit_offer or pass, and wait_for_change until final standings. Waits only return viewer-visible changes.' });
  const localize = z.object({ locale: language.default('en') });
  const withLocale = credentials.extend(localize.shape);
  server.registerTool('get_rules', { description: 'Read the written rules and a worked example.', inputSchema: localize },
    ({ locale }) => output({ locale, rules: catalogs[locale].rules }, locale));
  server.registerTool('create_room', { description: 'Create a room. Allow agents for an MCP test. Add a name to reserve a separate human player credential for a human host.',
    inputSchema: createInput.extend(localize.shape) }, async ({ locale, ...data }) =>
    output(!local && data.name ? failure('BAD_INPUT') : await createRoom(env, actor, data), locale));
  server.registerTool('join_room', { description: 'Join a lobby as a labelled MCP agent. Save your room, seatId and private token.',
    inputSchema: joinInput.extend(localize.shape) }, async ({ room, name, locale }) =>
    output(await enterRoom(env, actor, 'player', room, 'agent', name), locale));
  server.registerTool('spectate', { description: 'Join as a spectator and obtain a public-view credential.', inputSchema: watchInput.extend(localize.shape) },
    async ({ room, locale }) => output(await enterRoom(env, actor, 'spectator', room, 'agent'), locale));
  server.registerTool('pair_display', { description: 'Redeem a six-digit TV pairing code for a public-view credential.', inputSchema: pairInput.extend(localize.shape) },
    async ({ code, locale }) => output(await pairRoom(env, actor, code), locale));
  server.registerTool('get_state', { description: 'Get the latest state for your own role, including your private choice if you are a player.',
    inputSchema: withLocale }, async ({ locale, ...auth }, context) =>
    output(await exchange(env, auth, { signal: context.signal }), locale));
  server.registerTool('wait_for_change', { description: 'Wait up to 30 seconds for a change visible to you. Pass your latest view.revision as after. A timeout is normal.',
    inputSchema: withLocale.extend({ after: revision, timeoutMs: z.number().int().min(100).max(30_000).default(30_000) }) },
    async ({ locale, after, timeoutMs, ...auth }, context) =>
    output(await exchange(env, auth, { after, timeoutMs, signal: context.signal }), locale));

  const command = withLocale.extend({ seq: seq.optional() });
  function register<S extends z.ZodRawShape>(name: string, description: string, fields: S,
    make: (data: z.output<z.ZodObject<S>>, sequence: number) => Action) {
    const shape: z.ZodRawShape = { ...command.shape, ...fields };
    server.registerTool(name, { description, inputSchema: shape }, async (input, context) => {
      const { locale, room, token, seq: sequence } = command.parse({
        locale: input.locale, room: input.room, token: input.token, seq: input.seq,
      });
      const effectiveSequence = sequence ?? Date.now();
      const toolData = z.object(fields).parse(input);
      return output(await exchange(env, { room, token }, { action: make(toolData, effectiveSequence), signal: context.signal }), locale);
    });
  }
  register('submit_offer', 'Privately submit or replace an offer during the indicated day. Price must be inside the buyer’s bounds.',
    { ...actions.choose.pick({ day: true }).shape, offer: actions.choose.shape.offer.unwrap() },
    ({ day, offer }, seq) => ({ type: 'choose', day, offer, seq }));
  const pass = ({ day }: { day: number }, seq: number): Action => ({ type: 'choose', day, offer: null, seq });
  register('pass', 'Privately pass for the indicated day. You can still submit an offer until the deadline.',
    actions.choose.pick({ day: true }).shape, pass);
  register('withdraw_offer', 'Withdraw your offer for the indicated day. You can still submit a new offer until the deadline.',
    actions.choose.pick({ day: true }).shape, pass);
  register('start_game', 'Host only. Lock the roster and start day one.', {}, (_, seq) => ({ type: 'start', seq }));
  register('add_bot', 'Host only. Add a seeded bot to the lobby.', actions.add_bot.omit({ seq: true }).shape,
    ({ name }, seq) => ({ type: 'add_bot', name, seq }));
  register('remove_seat', 'Host only. Remove a lobby seat or freeze a seat during play.', actions.remove_seat.omit({ seq: true }).shape,
    ({ seatId }, seq) => ({ type: 'remove_seat', seatId, seq }));
  register('set_settings', 'Host only. Change the lobby language or allow agent seats.', actions.settings.omit({ seq: true }).shape,
    ({ language, allowAgents }, seq) => ({ type: 'settings', language, allowAgents, seq }));
  register('create_tv_code', 'Host only. Issue a five-minute, single-use TV code.', {}, (_, seq) => ({ type: 'pair_tv', seq }));
  register('export_game', 'Host only. Export the finished replay. Offer edits and submission times are private.', {},
    (_, seq) => ({ type: 'export_game', seq }));

  const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true, maxRequestBodySize: 16384 });
  await server.connect(transport);
  try {
    return await transport.handleRequest(request, { parsedBody });
  } finally {
    await server.close();
  }
}
