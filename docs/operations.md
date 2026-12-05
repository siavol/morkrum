# Running Morkrum

Everything you need to keep the live site going: logs, stats, deploys, secrets, and the admin tear-off.

## Observability

Workers Logs and Traces are on in `wrangler.jsonc`. Each room writes one JSON log line per event
(`room_open`, `join`, `leave`, `rename`, `rate_limited`, `room_empty`, `sheet_expired`, `sheet_torn_off`) with the room name, how many
people are in it, the sheet length, and on `leave` / `room_empty` the number of keystrokes and
seconds. What people type is never logged. Locally, `wrangler dev` prints the same lines.

### Usage stats

[`/stats`](https://morkrum.storks.cloud/stats) shows rooms, people, keystrokes and the most
people at once, for 24 hours, 7 days or 90 days. When someone leaves, the room writes a `visit` data
point to Workers Analytics Engine (dataset `morkrum_usage`); when the last one leaves, a `room` point
(which also says whether the sheet already had letters, i.e. someone came back to it); when a sheet is
erased or torn off, a `sheet` point (letters on it, seconds it lived). They hold numbers only and a random
id: the sheet's own (made with its first letter, gone with the sheet), or one per room opening while the
sheet is blank. No room names, no names of people, no text. `/api/stats` reads them back through the Analytics Engine SQL API
with the `STATS_TOKEN` secret (an API token with *Account → Account Analytics → Read*) and caches
the answer for 5 minutes. Analytics Engine keeps data for 3 months.

Page views (all visitors, countries, browsers, referrers; no cookies) are in Cloudflare Web
Analytics. The beacon loads only on `morkrum.storks.cloud`, so specs and previews are not counted.

## CI and deploy

`.github/workflows/ci.yml`: every pull request and push runs the type check and all specs and uploads
the report to GitHub Pages: `https://siavol.github.io/morkrum/reports/pr-<n>/` for a pull request
(linked in a PR comment) and `…/reports/main/` for main. A push to `main` that passes deploys with `cloudflare/wrangler-action` and runs the
`@smoke` specs against the live URL. It needs two repository secrets:
`CLOUDFLARE_API_TOKEN` (token from the "Edit Cloudflare Workers" template) and `CLOUDFLARE_ACCOUNT_ID`,
plus `STATS_TOKEN` (read-only, see Usage stats), which the deploy passes to the Worker as a secret.
The token also needs *Zone → Workers Routes → Edit* (and *Zone → Zone → Read*) for `storks.cloud`,
because the deploy attaches the Worker to its custom domain.
For the reports, GitHub Pages must serve the `gh-pages` branch (Settings → Pages → Deploy from a branch).

## Addresses

The live site is `https://morkrum.storks.cloud`, a Workers Custom Domain declared in `wrangler.jsonc`
(`storks.cloud` is a zone in the same Cloudflare account; the deploy creates the DNS record and certificate).
The old `https://morkrum.siavol.workers.dev` stays on: page loads there get a 302 (temporary, so browsers don't remember it) to the same path on the new
address, while WebSocket and API calls are still served, so tabs left open keep working. The smoke specs
run against the workers.dev deployment URL with an `X-Morkrum-Stay` header, which skips that redirect:
the `storks.cloud` zone has bot protection on, and it challenges GitHub's runners. Previews live at
`pr-<n>-morkrum.siavol.workers.dev` and are not redirected.

## Tearing off a sheet

Anyone with a link can type on a sheet, and there is no Backspace. When something on a sheet has to go,
open [`/admin`](https://morkrum.storks.cloud/admin), enter the admin key and unlock the browser. From then
on that browser shows a **tear off** button (scissors) in every room; it asks once, then erases the sheet for
everyone. Nobody else sees the button. The key is the `ADMIN_TOKEN` secret of the Worker. Like `STATS_TOKEN`, it is kept as a GitHub Actions secret
(*Settings → Secrets and variables → Actions*) and CI uploads it to the Worker on every deploy.
Without it, `/admin` cannot unlock anything. The same works from a terminal:

```sh
curl -X POST -H "Authorization: Bearer $ADMIN_TOKEN" https://morkrum.storks.cloud/api/rooms/<room>/tear-off
```

## Run

```sh
npm install
npm run dev      # http://localhost:8787
npm run deploy   # manual deploy, normally CI does this
```
