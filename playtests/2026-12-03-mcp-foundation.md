# Harbor Market MCP foundation

December 3, 2026. Local Worker on port 5173. Five days with 40-second offer windows and 15-second recaps in English. Room YSWZ2 used one host-controlled trader, two separately prompted MCP subagents, two seeded bots, and a paired TV.

| Rank | Seat | Style | Credits | Crates filled |
| --- | --- | --- | ---: | ---: |
| 1 | Gull | Seeded bot | 37 | 11 |
| 2 | Breakwater | Careful subagent | 23 | 13 |
| 3 | Tern | Seeded bot | 13 | 7 |
| 4 | Harbormaster | Host-controlled trader | 11 | 9 |
| 5 | Tide Runner | Aggressive subagent | −3 | 3 |

Both subagents read the written rules via MCP, played all five days and observed the game end. They reported no stalled phase, rules ambiguity affecting play, or early exposure of another trader's offer, edits or submission times. The host verified that public TV state was byte-identical across its trader's private edits on all five days. A day-one TV wait timed out with the same revision during submission, withdrawal and replacement.

| Severity | Finding | Disposition |
| --- | --- | --- |
| Blocking, closed before Start | MCP action validation rejected tool-specific fields such as the optional bot name. | The adapter now validates action fields separately from credentials. Host and subagents exercised the action fields through the finished game. |
| Expected rejection | The host and both subagents deliberately exceeded a buyer's cap and received PRICE_CAP. | Previous accepted offers stayed intact. |
| Minor | A timeout returns a view with the unchanged revision. | The MCP reply also carries timedOut true, confirmed by the host and Tide Runner. |
| Minor | Pass and withdrawal both show an accepted pass in the private projection. | Both intentionally settle the same way. |
| Minor | Display names are resolved through the roster when results refer to seat IDs. | Stable seat IDs are documented by the returned roster. |

The [finished export](2026-12-03-mcp-foundation.replay.json) reproduced all five settlements and standings byte for byte. Thirty-two loopback MCP reads of the finished TV state measured 28 ms p95, 35 ms maximum, excluding waits. This measurement covers state reads on this machine.
