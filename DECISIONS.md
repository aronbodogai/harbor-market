# Decisions

Choices made where `GAME_RULES.md` was silent, ambiguous or could not be followed as written, and every owner's call. Newest first. One line per decision; say who decided ("owner's call") when it was not derived from the rules.

## Game-specific

### 2026-12-03

- The owner approved making the Harbor Market repository public and requiring a pull request with green CI before updating `main`.
- The owner requested a narrated how-to-play animation, superseding the text-only presentation in GAME_RULES §6 for the hosted app. The animation uses six captioned scenes alongside the written rules (NFR-UX-4).
- Codex configured the hosted MCP path as a dedicated Cloudflare Access application with Managed OAuth and email one-time PIN sign-in. Browser play stays open to guests.
- Codex used Cloudflare's current `@cloudflare/vitest-plugin` integration for the workerd tests. The browser quality gate uses the real five-day schedule, so it takes longer than the three-minute gate target.
- The owner approved the Harbor Market profile and its four NFR overrides before implementation.
- Codex started Harbor Market from the Fish Shop queue entry. The original design uses two buyers, capacity limits, pay-as-offered settlement and a fee on all offered crates (rules §§1 and 4).
- Codex set 4–10 seats, five fixed market days, 40-second offer windows and 15-second recaps as first-playtest defaults (rules §§2–3).
- Codex set the market terms, per-crate allocation, rotating equal-price priority and final tie-break to make every result reproducible from the reveal (rules §4).
- Codex chose automatic passes for missing offers, preserved accepted offers across reconnects and kept frozen midgame seats in the standings (rules §4).
- Codex kept revisions and exact submission times private after the game while making settled final choices replayable (rules §§4.4 and 5).
- Codex selected written English and Hungarian rules for stage 1, with Korean optional and the game language locked at Start (rules §6).
- Codex used `harbor-market.aroncreates.com` as a provisional stage 2 domain (rules §1).
- NFR-PERF-1 measures private acknowledgements and public updates separately under the same latency target (rules §5).
- NFR-GAME-1 checks fixed-window offer privacy through WebSocket and MCP (rules §§3 and 5).
- NFR-GAME-2 checks deterministic allocation and settlement replay (rules §§4.2–4.4).
- NFR-GAME-3 requires four player seats in the end-to-end game (rules §2).

## Inherited from the template (2026-12-03)

Platform defaults carried over from Mystery Stock Market and Time Budget. They hold unless `GAME_RULES.md` or a later decision says otherwise.

- **Runtime:** one Cloudflare Worker. Each room is a SQLite-backed Durable Object (WebSocket Hibernation, alarms) storing a snapshot plus an append-only action log; the snapshot is written after every accepted action.
- **Determinism:** the engine is pure and seeded; a game is its seed + ordered actions. Hosts can export a finished game (`<slug>-game-v1`) for bug reports; only finished games, so nothing hidden leaks.
- **Identity:** player, host, TV and spectator credentials are separate 128-bit tokens; the Worker stores hashes. Kicked in the lobby = removed; kicked mid-game = seat frozen.
- **Retries:** client action `seq` starts from the current timestamp and increments (persisted per room); the server ignores any `seq` ≤ the last applied one for that seat.
- **Timers:** deadlines run from Durable Object alarms; clients show server time with an offset.
- **Cleanup:** idle lobbies close after 30 minutes; finished rooms after 1 hour; every game has a hard time cap.
- **Rate limits:** per IP (or agent account) with exact rolling limits; Cloudflare's built-in Rate Limiting binding is acceptable when a new Durable Object class would block branch previews.
- **Local origin:** empty `PUBLIC_ORIGIN` in `.dev.vars` makes join links and QR codes use the request origin (localhost or LAN IP).
- **TV pairing:** short-lived random 6-digit codes with collision retry; the room code stays in the TV URL so it reconnects after a reload.
- **Language:** the host picks the game language in the lobby; from the countdown until the next lobby every screen uses it, so the whole table reads the same rule wording.
- **Done means played by agents (owner's call, 2026-12-03):** every change is play-tested to the end through `/mcp` by subagents in separate seats (`playtest` skill) and written up in `playtests/`. So the MCP server is built in stage 1 with the engine, before the browser UI; `.mcp.json` registers the local server as `game-local`. Every work session starts with `npm run creds`; agents never enter credentials.
- **MCP (public from stage 2):** `/mcp` on the same Worker with the MCP TypeScript SDK's stateless handler; each tool call opens a short WebSocket to the room so agents get the same validation, limits and projection as people. Cloudflare Access Managed OAuth guards `/mcp` only; `MCP_DEV_LOGIN=1` skips it in local dev and tests. Agent seats are labelled and hosts can turn them off.
- **Health:** `/api/health` answers only when `PUBLIC_ORIGIN` is empty (local dev).
- **Tests:** Vitest for the engine (Node) and the Worker (`@cloudflare/vitest-pool-workers`, workerd); Playwright for one end-to-end game with WebSocket frame scanning.
- **Deploy:** Cloudflare Workers Builds deploys `main`; GitHub Actions runs the `quality` check required to merge.
- **UI:** dark and light themes from `prefers-color-scheme` with a saved override; up/down and state always carry an arrow or text, never colour alone.
