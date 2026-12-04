# Morkrum

**▶ Try it: [morkrum.siavol.workers.dev](https://morkrum.siavol.workers.dev)**

A shared-sheet chat modeled on linked teletypes (named after the Morkrum Company, 1906).

<p align="center"><img src="docs/screenshot.png" alt="Three people typing on one Morkrum sheet on a phone, each in their own ink" width="360"></p>

- One shared sheet per room. No send button: every key you press prints for everyone at once.
- People can type at the same time; letters land in the order the server receives them.
- Each participant prints in their own colour under a name from teletype history (click yours to change it).
- No Backspace: what is printed stays printed. No paste either.
- After two minutes of silence the sheet prints the time between lines, as a teletype stamping the clock. Hover a letter to see who typed it and when.
- The sheet outlives an empty room: post a link anywhere and whoever comes by later sees the talk and can carry on.
  A sheet is erased 30 days after its last keystroke. The owner can tear a sheet off sooner (see [Tearing off a sheet](#tearing-off-a-sheet)).

## How it works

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

## Tearing off a sheet

Anyone with a link can type on a sheet, and there is no Backspace. When something on a sheet has to go,
open [`/admin`](https://morkrum.siavol.workers.dev/admin), enter the admin key and unlock the browser. From then
on that browser shows a **tear off** button (scissors) in every room; it asks once, then erases the sheet for
everyone. Nobody else sees the button. The key is the `ADMIN_TOKEN` secret of the Worker. Like `STATS_TOKEN`, it is kept as a GitHub Actions secret
(*Settings → Secrets and variables → Actions*) and CI uploads it to the Worker on every deploy.
Without it, `/admin` cannot unlock anything. The same works from a terminal:

```sh
curl -X POST -H "Authorization: Bearer $ADMIN_TOKEN" https://morkrum.siavol.workers.dev/api/rooms/<room>/tear-off
```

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

## Observability

Workers Logs and Traces are on in `wrangler.jsonc`. Each room writes one JSON log line per event
(`room_open`, `join`, `leave`, `rename`, `rate_limited`, `room_empty`, `sheet_expired`, `sheet_torn_off`) with the room name, how many
people are in it, the sheet length, and on `leave` / `room_empty` the number of keystrokes and
seconds. What people type is never logged. Locally, `wrangler dev` prints the same lines.

### Usage stats

[`/stats`](https://morkrum.siavol.workers.dev/stats) shows rooms, people, keystrokes and the most
people at once, for 24 hours, 7 days or 90 days. When someone leaves, the room writes a `visit` data
point to Workers Analytics Engine (dataset `morkrum_usage`); when the last one leaves, a `room` point
(which also says whether the sheet already had letters, i.e. someone came back to it); when a sheet is
erased or torn off, a `sheet` point (letters on it, seconds it lived). They hold numbers only and a random
id: the sheet's own (made with its first letter, gone with the sheet), or one per room opening while the
sheet is blank. No room names, no names of people, no text. `/api/stats` reads them back through the Analytics Engine SQL API
with the `STATS_TOKEN` secret (an API token with *Account → Account Analytics → Read*) and caches
the answer for 5 minutes. Analytics Engine keeps data for 3 months.

Page views (all visitors, countries, browsers, referrers; no cookies) are in Cloudflare Web
Analytics. The beacon loads only on `morkrum.siavol.workers.dev`, so specs and previews are not counted.

## CI and deploy

`.github/workflows/ci.yml`: every pull request and push runs the type check and all specs and uploads
the report to GitHub Pages: `https://siavol.github.io/morkrum/reports/pr-<n>/` for a pull request
(linked in a PR comment) and `…/reports/main/` for main. A push to `main` that passes deploys with `cloudflare/wrangler-action` and runs the
`@smoke` specs against the live URL. It needs two repository secrets:
`CLOUDFLARE_API_TOKEN` (token from the "Edit Cloudflare Workers" template) and `CLOUDFLARE_ACCOUNT_ID`,
plus `STATS_TOKEN` (read-only, see Usage stats), which the deploy passes to the Worker as a secret.
For the reports, GitHub Pages must serve the `gh-pages` branch (Settings → Pages → Deploy from a branch).

## Run

```sh
npm install
npm run dev      # http://localhost:8787
npm run deploy   # manual deploy, normally CI does this
```
