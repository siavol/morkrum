# How Morkrum works

## The Worker and the rooms

One Cloudflare Worker serves the page from `public/` and routes `/ws/<room>` to a Durable Object,
one per room (`idFromName`). The object keeps a log of keystrokes `[seq, user, char, time]` in memory and
broadcasts each one to everybody, the author included. It also writes the log to its own SQLite storage
in batches every 5 seconds while people type (one row per batch, so the free plan's 100,000 rows written a
day go a long way), together with the names and inks of the people who typed. An alarm erases all of it
once nobody has typed for 30 days (`KEEP_SECONDS` overrides that, for the specs). Clients print letters only when they come
back from the server, so every screen shows the same order.

Protocol (JSON over WebSocket):

| Direction | Message |
| --- | --- |
| client → server | `{"k":"a"}` one character or `"\n"`; `{"name":"Baudot"}` |
| server → all | `{"s":12,"u":3,"k":"a"}`, `{"join":{"u":3,"name":"Krum","color":"#2c5aa0"}}`, `{"leave":3}`, `{"rename":{"u":3,"name":"Baudot"}}` |
| server → newcomer | `{"hello":{"you":3,"users":[…],"log":[[seq,u,k],…]}}` |

Limits: 30 keystrokes per second per connection, 50,000 keystrokes per sheet (oldest dropped).

## Specs

The behaviour is described in plain English in `features/*.feature` (Gherkin) and checked by
Cucumber.js driving real browsers with Playwright: each person in a scenario gets their own browser,
desktop or phone. After every action and check, everyone's screen is captured into the report.

```sh
npx playwright install chromium   # once
npm test                          # starts wrangler dev, runs all specs
open reports/morkrum.html         # the report, with screenshots
BASE_URL=https://… npm test -- --tags @smoke   # smoke specs against a live site
```
