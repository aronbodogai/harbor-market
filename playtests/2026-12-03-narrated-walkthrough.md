# Narrated walkthrough and MCP clock playtest

December 3, 2026. The release adds six captioned how-to-play scenes in English and Hungarian. The app bundles the twelve recorded clips, and the written rules remain reachable in the same dialog.

## Browser verification

Both narrations played from scene one to the end and replayed from the beginning. English took 70.4 seconds and Hungarian took 99.1 seconds. Chromium, Firefox, and WebKit decoded the local clips and advanced to the next scene. The largest clip is 167,949 bytes. After the first clip's metadata loaded, playback began in 4–10 ms on local loopback. Browser checks also covered pause, dismiss, written rules, reduced motion, accessibility scanning, and a 360 px viewport. No external resource requests were observed during the walkthrough.

## First MCP game

Room 6Q2TF used English, a TV, one host-controlled trader, two seeded bots, and two independent subagents. Quayside and Breakwater finished all five days. The two bots shared first on 28 credits and ten crates. Both subagents independently found that an unchanged wait carried a timestamp captured before the wait.

## MCP retest

Room CDR44 used Hungarian, a paired TV, five full 40-second markets, and two independently prompted subagents. Both read the rules via MCP, finished all five days, and observed all four recap phases.

| Rank | Seat | Style | Credits | Crates filled |
| --- | --- | --- | ---: | ---: |
| 1 | Kárász | Seeded bot | 42 | 12 |
| 2 | Gém | Seeded bot | 25 | 9 |
| 3 | Jasmin | Careful subagent | 23 | 14 |
| 4 | Kompvezető | Host-controlled trader | 10 | 10 |
| 5 | Partjel | Experimental subagent | 2 | 4 |

| Severity | Finding | Disposition |
| --- | --- | --- |
| Fixed before release | Unchanged waits could overstate the time left in an offer window. | A workerd regression test reproduced the stale timestamp before the fix. Unchanged replies now use the time the reply is issued. During the retest, two unchanged TV waits carried timestamps 75 ms and 72 ms old on receipt. Both agents independently confirmed current times in their player views. |
| Minor, clarified | Both pass and withdrawal confirm a decision with an empty offer. Players can make a new offer after either action. | The pass tool and README explain this. Partjel replaced a pass and withdrew and resubmitted in the retest. |
| Expected rejection | Partjel deliberately exceeded the day-one Ferry cap. | PRICE_CAP returned the cap and the room preserved the previous selection. Jasmin received no error codes. |
| Minor, documented | A timed-out wait returns the same full view and revision. | Use the top-level timedOut flag and compare revisions. The roster matches result seat IDs to display names. |

The host compared the paired TV view before and after a private offer on all five days. The views matched byte for byte even when the TV was waiting. Both subagents reported no hidden information, phase stalls, or blocking rule confusion. The [retained replay](2026-12-03-narrated-walkthrough.replay.json) reproduced all five settlements and standings. No blocking findings remain.
