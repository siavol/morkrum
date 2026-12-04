# Morkrum

**▶ Try it: [morkrum.siavol.workers.dev](https://morkrum.siavol.workers.dev)**

A shared-sheet chat modeled on linked teletypes (named after the Morkrum Company, 1906).

<p align="center"><img src="docs/screenshot.png" alt="Three people typing on one Morkrum sheet on a phone, each in their own ink" width="360"></p>

- One shared sheet per room. No send button: every key you press prints for everyone at once.
- People can type at the same time; letters land in the order the server receives them.
- Each participant prints in their own colour under a name from teletype history (click yours to change it).
- No Backspace: what is printed stays printed. No paste either.
- After two minutes of silence the sheet prints the time between lines, as a teletype stamping the clock. Hover a letter to see who typed it and when.
- Nothing is stored. A room lives in memory while someone is in it; when the last person leaves, the sheet is gone.

## How it works

One Cloudflare Worker serves the page from `public/` and routes `/ws/<room>` to a Durable Object,
one per room (`idFromName`). The object keeps a log of keystrokes `[seq, user, char]` in memory and
broadcasts each one to everybody, the author included. Clients print letters only when they come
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

## Observability

Workers Logs and Traces are on in `wrangler.jsonc`. Each room writes one JSON log line per event
(`room_open`, `join`, `leave`, `rename`, `rate_limited`, `room_empty`) with the room name, how many
people are in it, the sheet length, and on `leave` / `room_empty` the number of keystrokes and
seconds. What people type is never logged. Locally, `wrangler dev` prints the same lines.

## CI and deploy

`.github/workflows/ci.yml`: every pull request and push runs the type check and all specs and uploads
the report to GitHub Pages: `https://siavol.github.io/morkrum/reports/pr-<n>/` for a pull request
(linked in a PR comment) and `…/reports/main/` for main. A push to `main` that passes deploys with `cloudflare/wrangler-action` and runs the
`@smoke` specs against the live URL. It needs two repository secrets:
`CLOUDFLARE_API_TOKEN` (token from the "Edit Cloudflare Workers" template) and `CLOUDFLARE_ACCOUNT_ID`.
For the reports, GitHub Pages must serve the `gh-pages` branch (Settings → Pages → Deploy from a branch).

## Run

```sh
npm install
npm run dev      # http://localhost:8787
npm run deploy   # manual deploy, normally CI does this
```
