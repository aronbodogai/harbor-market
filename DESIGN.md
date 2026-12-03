# Harbor Market design system

A harbor dispatch board with two buyers side by side on the TV. Sea-glass accents highlight the market phase and results. Tabular figures align capacities, offers and fills. Phones use a single-column form with system fonts for offline LAN play.

## Tokens

Define on `:root`. Start from the device's colour preference and persist a local override.

| Role | Dark | Light |
| --- | --- | --- |
| Canvas | `#10121a` | `#f1f0f7` |
| Surface | `#191c27` | `#ffffff` |
| Inset | `#12141e` | `#f7f6fc` |
| Raised | `#242838` | `#e9e8f3` |
| Border | `#34394c` | `#c7c6d6` |
| Primary text | `#f3f3fa` | `#1b1d2b` |
| Secondary text | `#b8bcd0` | `#55596c` |
| Interactive indigo | `#a9a9ff` | `#4b42bd` |
| Game accent | `#71d8cf` | `#0e6667` |
| Connected | `#96e0c0` | `#135f45` |

Radii: 10 px controls, 16 px panels, 24 px full sections. Spacing on a 4 px grid.

## Rules

- Indigo only for interactive elements.
- At most two font weights per screen; tabular numerals for scores and timers.
- State (phase, connection, winner, up/down) always has text or an arrow, not colour alone.
- Touch targets ≥ 44 px; usable at 360 px; TV mode enlarges scores for 3 m reading.
- Respect `prefers-reduced-motion`.
- Favicon: transparent background, legible on light and dark tabs.

## Screens

- **Home:** premise, limits, create or join.
- **Lobby:** room code centred; host reveals invite link + QR, pairs a TV, adds bots, picks the game language, starts.
- **Game:** Day and timer above the buyer cards. A player selects one buyer, adjusts crates and price, reviews the fee, and submits or passes. Show that seat's accepted choice privately and keep the edit action available until the deadline.
- **Reveal:** Show ask, offered crates, filled crates, fee and net profit in settlement order. Keep the running standings visible.
- **Results:** Total profit, crates filled, shared places and a finished-game export for the host.
- **TV (`/tv`):** Pairing form, then public buyer terms, priority, countdown and settlement.

## Artwork

The home image is an original blue-hour harbor photograph generated with the built-in ImageGen tool and encoded locally as `public/harbor-dusk.webp`. The prompt called for a working northern European harbor, a moored ferry and workboats, stacked crates on a timber quay, amber windows and slate-blue open water.
