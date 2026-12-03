# Harbor Market

## 1. Summary

- **Pitch:** Run a harbor stall for five market days. Each day, send one sealed offer to either the Ferry or Hotel buyers. A low price improves your chance of selling, and a high price earns more per crate. Every crate you offer costs a fee.
- **Inspiration:** The sealed pricing decisions in the Fish Shop entry from *The Genius*, season 4, episode 4. Harbor Market uses two order books, limited buyer capacity and pay-as-offered settlement.
- **Production domain:** `harbor-market.aroncreates.com` is provisional for stage 2.

## 2. Table

- **Players:** 4–10 seats, including bots. At least one seat is human. A host may play or run the room from a separate host view.
- **Spectators and TVs:** Up to 8 spectators and 4 paired TVs. Every public screen shows the same market cards, phase, timer and results.
- **Bots:** The host may add labelled bots in the lobby. Each bot uses its own seeded random stream to choose a buyer, a quantity and a legal price uniformly. It uses public market terms and never sees anyone's current offer.
- **MCP agents:** Allowed in stage 1 local playtests. Stage 2 supports labelled agent seats when the host enables them.

## 3. Round flow and timing

1. **Start.** Lock the roster and language. Show day 1 and both buyers' terms on every screen. Each seat starts at 0 credits.
2. **Offer, 40 seconds.** Each player chooses one buyer, offers 1–3 crates, and sets one whole-credit asking price per crate. A player may also pass. Players can review, replace or withdraw their own offer until the server deadline. The server confirms the last accepted choice privately.
3. **Reveal, 15 seconds.** At the deadline the server settles both orders, then publishes offers, fills, fees, round profit and running standings together. The next day starts when the recap ends. The timer never closes early.
4. **Finish.** There are exactly five market days and a 15-minute hard time cap from Start. On day 5 the final standings appear with the reveal. If the hard cap interrupts an offer window, settle its accepted offers and finish. If it interrupts a recap, finish with the standings already published. A normal game takes 4 minutes 20 seconds once started.

Timing model is `timed-rounds`. The server accepts an offer received strictly before the deadline. Pricing and tie-breaks never use submission order. Targets are p95 ≤ 250 ms on local Wi-Fi and ≤ 100 ms server time for settlement at full capacity.

## 4. Exact rules

### 4.1 Buyer terms

`N` is the locked seat count, including bots and any seat that disconnects later. Buyer capacities and price caps are public at the start of each day. Crates and unfilled demand expire after each day.

| Day | Ferry capacity | Ferry price cap | Hotel capacity | Hotel price cap |
| --- | ---: | ---: | ---: | ---: |
| 1 | N + 1 | 6 | ceil(N / 2) + 1 | 9 |
| 2 | N + 2 | 7 | ceil(N / 2) | 8 |
| 3 | N + 3 | 5 | ceil(N / 2) + 1 | 9 |
| 4 | N | 6 | ceil(N / 2) + 2 | 8 |
| 5 | N + 2 | 7 | ceil(N / 2) + 1 | 9 |

### 4.2 Offers and allocation

1. An offer is one buyer, an integer quantity of 1–3 and a whole-credit asking price from 3 up to that buyer's price cap, inclusive. The server rejects an invalid edit and keeps the previous accepted choice. Pass or withdraw clears an active offer. A disconnected player keeps their accepted choice and may reconnect to revise it before the deadline. A player with no accepted offer at the deadline passes.
2. For each buyer, fill offers in ascending order of asking price until capacity runs out. Resolve equal asks one crate at a time, cycling through seats at that price in the day's priority order. Skip seats with no remaining crates at that price. Lower tiers fill completely before higher tiers receive any crates.
3. Use a single circular priority order shuffled at Start. On day `d`, the Ferry starts at zero-based offset `(d − 1) mod N` and the Hotel starts at `(d − 1 + floor(N / 2)) mod N`. Both wrap in the same direction. Show each buyer's priority order during the offer window. Use it for every price tier that day.
4. Each filled crate earns its own offer price. Pay a fee of 2 credits per offered crate, including unfilled crates. A pass has no fee or revenue. The score can go below 0. Fees are scored at settlement and never limit a player's ability to offer.

### 4.3 Score and winner

- **Day profit** = filled crates × asking price − 2 × offered crates.
- **Total score** = sum of all day profits. Higher scores place first. Break an equal score by total crates filled across the game. A tie on both values shares the place. Ranks following a tie skip the occupied places, such as 1, 1, 3.
- There are no eliminations. A seat removed by the host after Start is frozen. Its current accepted offer settles and it passes on later days. The seat stays on the scoreboard.

### 4.4 Randomness and replay

The room seed determines the initial priority shuffle and each bot's random stream. The priority order and the full buyer schedule are public after Start. Human offers, server phase transitions and the seed are sufficient to replay scoring. A finished game export contains the seed, public phase transitions, final selections at each deadline and settlement outcomes. Offer edits and exact submission times remain private and are omitted from the export.

## 5. Hidden information and server authority

| State | Seat that owns it | Other players and host | Spectators and TV | Reveal |
| --- | --- | --- | --- | --- |
| Day, buyer terms, priority, scores through previous day, remaining time | Yes | Yes | Yes | At opening |
| Current choice, provisional edits, confirmation and submission status | Yes | Private | Private | Final choice revealed at settlement |
| Offer edit history and exact submission times | Own confirmation only | Private | Private | Remains private |
| Final offers, fills, fees, profit and running rank | Yes | Yes | Yes | One public settlement at deadline |

Browsers and MCP clients send intents. The room validates the phase, sequence number, deadline and offer. A seat's offer edit only changes its own projection. It emits no public packet, visible revision or ready count. The TV can explain the markets from public terms even when every seat has submitted early.

## 6. Languages and presentation

- English and Hungarian are required. Korean is optional. The host chooses the game language in the lobby, and the room locks it at Start.
- Written rules are available before and during play. Stage 1 uses text with a worked example. Narration and rules video are outside this first version.
- The game works on an offline LAN. Phone screens carry the offer form and the confirmation. The TV carries both buyer cards, the shared timer and the settlement.
- Visual mood is a harbor dispatch board with indigo controls, sea-glass accents, tabular figures and clear allocation rows.

## 7. Changes to the baseline requirements

| ID | Change | Reason |
| --- | --- | --- |
| NFR-PERF-1 | Measure private offer acknowledgements to the acting seat and public phase or settlement updates to all connected screens. Keep the existing latency target. | §5 limits offer acknowledgements to the acting seat. |
| NFR-GAME-1 | Fixed offer window. For 40 seconds neither public projections nor other seats' projections reveal offer activity. Publish settlement only when the server closes the window. | §§3 and 5 protect simultaneous offers. |
| NFR-GAME-2 | Deterministic allocation. Every fill, fee, score and tie-break can be reproduced from the published terms, priorities and final selections. | §§4.2–4.4 define a public audit trail. |
| NFR-GAME-3 | The end-to-end room uses at least four player seats. Two seats may be occupied by bots. | §2 requires four player seats. |

## 8. Worked examples

**Finite capacity and pay-as-offered.** Day 1 at a four-seat table, Ferry capacity is 5. Ada offers 3 at 3 and Béla offers 3 at 5. Ada fills 3 and profits 3 credits. Béla fills the remaining 2 and profits 4 credits. An otherwise empty Hotel accepts Csilla's 2 crates at 9 for a profit of 14. Dani passes for 0.

**Tied asks.** Day 1, Ferry capacity is 5. One seat has already filled 2 crates at a lower price. Ada and Béla each offer 3 at 5 and are the only seats left. The priority has Béla ahead of Ada, so the remaining three fills go Béla, Ada, Béla. Béla profits 4 and Ada incurs a loss of 1.

**No sale and tied standings.** An offer of 3 that fills 0 costs 6 credits. A 20-credit total with 7 filled crates beats a 20-credit total with 6 filled crates. Equal totals and equal numbers of filled crates share the rank.

## 9. Strategy notes

- The Hotel offers a higher ceiling and usually buys fewer crates. Check both daily capacities before picking it.
- Offering a third crate puts 2 more credits at risk even when the asking price stays the same.
- The published priority matters only among offers at the same price. Check where your seat stands if you expect several players to pick the same price.
