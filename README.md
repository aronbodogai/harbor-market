# Harbor Market

Harbor Market is an original real-time party game for 4–10 traders. The Ferry and Hotel publish their capacity and price caps each day. Players send one sealed offer per day, pay a fee on every offered crate, and earn credits on filled crates. The game takes 4 minutes 20 seconds once it starts.

The sealed pricing premise was inspired by Fish Shop from The Genius. Harbor Market uses its own rules, buyers, allocation, presentation and assets.

## Local play

Use the Node version in .nvmrc. Install dependencies with npm ci, run npm run creds and copy .dev.vars.example to .dev.vars when setting up a new machine. Start the server with npm run dev.

Open http://localhost:5173, create a room and share the invite link or QR code. For phones on the same network, run npm run dev -- --host and open the server's LAN address on the host device before generating the invite. Use a five-minute, single-use code from **Pair a TV** to connect a display at /tv. The app serves its artwork, scripts and styles locally.

**How to play** includes six animated scenes with optional English or Hungarian narration, matching captions, and a written rules tab. The [narration manifest](NARRATION.md) records the script and voice credits.

## MCP play

The local game-local connector is registered in .mcp.json. With MCP_DEV_LOGIN set to 1 in the local .dev.vars, use its tools or run npm run game-local -- list to discover them from a terminal. The CLI passes subsequent commands to the same MCP endpoint.

For example, npm run game-local -- get_rules locale=en reads the written rules. After the host enables MCP agents, an agent calls join_room with room and name, keeps the returned token private, and uses get_state, submit_offer or pass, and wait_for_change. Dotted CLI inputs such as offer.buyer=ferry and offer.quantity=2 describe an offer.

In a player view, self.accepted confirms a decision. A null self.offer means the player passed or withdrew, and the player can still submit an offer before the deadline. Use view.terms for the current buyer caps and priorities, and match seat IDs against view.seats to display names. An unchanged wait reply includes timedOut, the same revision, and the time of the reply in serverTime.

Finished matches can be exported from the host view. The export contains final selections, public transitions and scores. The TypeScript engine can reproduce the settlements using replaySettlements.

## Release and verification

Run npm run check before merge. The quality gate runs engine coverage, Durable Object tests in workerd, the production build, spec and translation checks, the secret scan, and a five-day browser game with two phones, two bots, and a paired TV. The browser test uses real game deadlines. Install Chromium with npx playwright install chromium when setting up Playwright locally.

Builds from main use Cloudflare Workers Builds. The production game uses the configured Workers custom domain. The production /mcp path requires Cloudflare Access with Managed OAuth. Browser play uses room credentials. The Access issuer and application audience are passed to Wrangler by Workers Builds. The local MCP bypass is for .dev.vars.

- [Game rules](GAME_RULES.md)
- [Design tokens and screens](DESIGN.md)
- [Generated requirements](NON_FUNCTIONAL_REQUIREMENTS.md)
- [Playtest reports](playtests/)
- [Hungarian translation review](TRANSLATION_REVIEW.md)
- [Third-party licenses](THIRD_PARTY.md)
