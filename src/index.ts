import { DurableObject } from "cloudflare:workers";

export interface Env {
  ROOM: DurableObjectNamespace<Room>;
  ASSETS: Fetcher;
  /** Usage counters (Workers Analytics Engine). Never gets what people typed or room names. */
  USAGE?: AnalyticsEngineDataset;
  /** For /api/stats: an API token with Account Analytics Read, and the account id. */
  STATS_TOKEN?: string;
  ACCOUNT_ID?: string;
}

const ROOM_NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/api/stats") return stats(request, env, ctx);
    const [, kind, raw] = url.pathname.split("/");

    if (kind === "ws" || kind === "r") {
      const room = decodeURIComponent(raw ?? "").toLowerCase();
      if (!ROOM_NAME.test(room)) {
        return new Response("Bad room name", { status: 404 });
      }
      if (kind === "ws") {
        if (request.headers.get("Upgrade") !== "websocket") {
          return new Response("Expected WebSocket", { status: 426 });
        }
        const stub = env.ROOM.get(env.ROOM.idFromName(room));
        const forward = new Request(request);
        forward.headers.set("X-Room", room); // so the room's logs can name it
        return stub.fetch(forward);
      }
      // /r/<name>: the same single page; it reads the room from the path.
      return env.ASSETS.fetch(new Request(new URL("/", url), request));
    }

    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;

// ---------------------------------------------------------------------------

/** Names from teletype history, handed out in order. */
const NAMES = [
  "Morton", "Krum", "Kleinschmidt", "Baudot", "Murray",
  "Creed", "Hughes", "Model 15", "Model 33", "Telex",
];
/** Eight inks. The client maps an ink number to a colour for its light or dark theme. */
const INKS = 8;

const MAX_LOG = 50_000;        // keystrokes kept on the sheet
const RATE = 30;               // keystrokes per second per socket
const MAX_NAME = 20;

interface User {
  id: number;
  name: string;
  ink: number;
  tokens: number;
  last: number;
  joined: number;
  strokes: number;
  limited?: boolean;
}

/** A keystroke: [seq, user id, character, server time in whole seconds since the epoch]. */
type Stroke = [number, number, string, number];

/**
 * One Room per sheet. It lives in memory while at least one socket is open:
 * the order in which this single-threaded object receives keystrokes is the
 * order on the sheet. Nothing is stored; when the last person leaves, the
 * sheet is gone.
 */
export class Room extends DurableObject<Env> {
  private users = new Map<WebSocket, User>();
  /** Everyone who has typed on or joined this sheet, still here or not, so their letters keep a name and ink. */
  private authors = new Map<number, ReturnType<typeof public_>>();
  private log: Stroke[] = [];
  private seq = 0;
  private nextId = 1;
  private nextColor = 0;
  private room = "?";
  private opened = 0;
  private strokes = 0;
  /** Random per opening of the room, so usage data can group visits without naming the room. */
  private visitId = "";
  private peak = 0;
  private people = 0;

  async fetch(request: Request): Promise<Response> {
    this.room = request.headers.get("X-Room") ?? this.room;
    if (this.users.size === 0) {
      this.opened = Date.now();
      this.strokes = 0;
      this.visitId = crypto.randomUUID();
      this.peak = 0;
      this.people = 0;
      this.event("room_open");
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();

    const user: User = {
      id: this.nextId++,
      name: this.freeName(),
      ink: this.nextColor++ % INKS,
      tokens: RATE,
      last: Date.now(),
      joined: Date.now(),
      strokes: 0,
    };
    this.users.set(server, user);
    this.authors.set(user.id, public_(user));
    this.people++;
    this.peak = Math.max(this.peak, this.users.size);
    this.event("join", { user: user.name });

    server.addEventListener("message", (e) => this.onMessage(server, e.data));
    server.addEventListener("close", () => this.leave(server));
    server.addEventListener("error", () => this.leave(server));

    send(server, {
      hello: { you: user.id, users: this.roster(), authors: [...this.authors.values()], log: this.log },
    });
    this.broadcast({ join: public_(user) }, server);

    return new Response(null, { status: 101, webSocket: client });
  }

  private onMessage(ws: WebSocket, data: string | ArrayBuffer) {
    const user = this.users.get(ws);
    if (!user || typeof data !== "string" || data.length > 200) return;

    let msg: { k?: unknown; name?: unknown };
    try {
      const parsed: unknown = JSON.parse(data);
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return;
      msg = parsed;
    } catch {
      return;
    }

    if (typeof msg.k === "string") {
      if (!isStroke(msg.k)) return;
      if (!this.take(user)) {
        if (!user.limited) this.event("rate_limited", { user: user.name });
        user.limited = true;
        return;
      }
      user.limited = false;
      user.strokes++;
      this.strokes++;
      // The server's clock, not the typist's, so everyone's marks agree.
      const stroke: Stroke = [++this.seq, user.id, msg.k, Math.floor(Date.now() / 1000)];
      this.log.push(stroke);
      if (this.log.length > MAX_LOG) this.log.splice(0, this.log.length - MAX_LOG);
      this.broadcast({ s: stroke[0], u: stroke[1], k: stroke[2], t: stroke[3] });
    } else if (typeof msg.name === "string") {
      const name = cleanName(msg.name);
      if (!name || name === user.name) return;
      const old = user.name;
      user.name = this.freeName(name, user);
      this.authors.set(user.id, public_(user));
      this.event("rename", { from: old, to: user.name });
      this.broadcast({ rename: { u: user.id, name: user.name } });
    }
  }

  private leave(ws: WebSocket) {
    const user = this.users.get(ws);
    if (!user) return;
    this.users.delete(ws);
    // Decide now: broadcast() can call leave() again for a dead socket, and only
    // the call that removed the last person may close the room.
    const last = this.users.size === 0;
    this.broadcast({ leave: user.id });
    const seconds = Math.round((Date.now() - user.joined) / 1000);
    this.event("leave", { user: user.name, strokes: user.strokes, seconds });
    this.count("visit", [user.strokes, seconds]);
    if (last) {
      const roomSeconds = Math.round((Date.now() - this.opened) / 1000);
      this.event("room_empty", {
        strokes: this.strokes,
        sheet: this.log.length,
        seconds: roomSeconds,
      });
      this.count("room", [this.strokes, roomSeconds, this.peak, this.people]);
      // Last one out: the sheet is torn off and thrown away.
      this.log = [];
      this.authors.clear();
      this.seq = 0;
      this.nextColor = 0;
    }
  }

  /** Token bucket: RATE strokes per second, bursts up to RATE. */
  private take(user: User): boolean {
    const now = Date.now();
    user.tokens = Math.min(RATE, user.tokens + ((now - user.last) / 1000) * RATE);
    user.last = now;
    if (user.tokens < 1) return false;
    user.tokens -= 1;
    return true;
  }

  /** The wanted name if free, else the first free history name, else "Name 2". */
  private freeName(wanted?: string, self?: User): string {
    const taken = new Set(
      [...this.users.values()].filter((u) => u !== self).map((u) => u.name.toLowerCase()),
    );
    const base = wanted ?? NAMES.find((n) => !taken.has(n.toLowerCase())) ?? NAMES[0];
    let name = base;
    for (let i = 2; taken.has(name.toLowerCase()); i++) name = `${base} ${i}`;
    return name;
  }

  /**
   * One structured log line per room event, for Workers Logs.
   * Never includes what people typed.
   */
  private event(event: string, fields: Record<string, unknown> = {}) {
    console.log(JSON.stringify({
      event, room: this.room, users: this.users.size, sheet: this.log.length, ...fields,
    }));
  }

  /**
   * One data point for usage stats: a kind ("visit" or "room") and numbers only.
   * doubles: [keystrokes, seconds, peak people at once, people in total].
   */
  private count(kind: "visit" | "room", doubles: number[]) {
    try {
      this.env.USAGE?.writeDataPoint({ indexes: [this.visitId], blobs: [kind], doubles });
    } catch (e) {
      console.log(JSON.stringify({ event: "usage_write_failed", error: String(e) }));
    }
  }

  private roster() {
    return [...this.users.values()].map(public_);
  }

  private broadcast(msg: unknown, except?: WebSocket) {
    const text = JSON.stringify(msg);
    for (const ws of this.users.keys()) {
      if (ws !== except) {
        try {
          ws.send(text);
        } catch {
          this.leave(ws);
        }
      }
    }
  }
}

function send(ws: WebSocket, msg: unknown) {
  ws.send(JSON.stringify(msg));
}

function public_(u: User) {
  return { u: u.id, name: u.name, ink: u.ink };
}

/** One printable character (a single code point) or a line feed. */
function isStroke(k: string): boolean {
  if (k === "\n") return true;
  const chars = Array.from(k);
  if (chars.length !== 1) return false;
  const cp = k.codePointAt(0)!;
  return cp >= 0x20 && cp !== 0x7f && !(cp >= 0x80 && cp < 0xa0);
}

function cleanName(raw: string): string {
  return Array.from(raw.replace(/[\u0000-\u001f\u007f-\u009f]/g, "").trim())
    .slice(0, MAX_NAME)
    .join("")
    .trim();
}

// ---------------------------------------------------------------------------
// /api/stats: hourly usage totals for the last 90 days, for the /stats page.

const DATASET = "morkrum_usage";
const STATS_SQL = `
SELECT
  toStartOfInterval(timestamp, INTERVAL '1' HOUR) AS t,
  blob1 AS kind,
  SUM(_sample_interval) AS n,
  SUM(_sample_interval * double1) AS strokes,
  SUM(_sample_interval * double2) AS seconds,
  SUM(if(double1 > 0, _sample_interval, 0)) AS typed,
  MAX(double3) AS peak
FROM ${DATASET}
WHERE timestamp > NOW() - INTERVAL '90' DAY
GROUP BY t, kind
ORDER BY t
FORMAT JSON`;

export interface StatsRow {
  t: string; kind: string; n: number; strokes: number; seconds: number; typed: number; peak: number;
}

async function stats(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const json = (body: unknown, maxAge = 300) => Response.json(body, {
    headers: { "Cache-Control": `public, max-age=${maxAge}` },
  });
  if (!env.STATS_TOKEN || !env.ACCOUNT_ID) return json({ configured: false }, 0);

  const cache = caches.default;
  const key = new Request(new URL("/api/stats", request.url));
  const hit = await cache.match(key);
  if (hit) return hit;

  const res = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${env.ACCOUNT_ID}/analytics_engine/sql`,
    { method: "POST", headers: { Authorization: `Bearer ${env.STATS_TOKEN}` }, body: STATS_SQL },
  );
  if (!res.ok) {
    console.log(JSON.stringify({ event: "stats_query_failed", status: res.status, body: (await res.text()).slice(0, 500) }));
    return json({ configured: true, error: "query failed" }, 0);
  }
  const { data } = await res.json<{ data: Record<string, unknown>[] }>();
  const rows: StatsRow[] = data.map((r) => ({
    t: String(r.t), kind: String(r.kind), n: Number(r.n), strokes: Number(r.strokes),
    seconds: Number(r.seconds), typed: Number(r.typed), peak: Number(r.peak),
  }));
  const out = json({ configured: true, rows });
  ctx.waitUntil(cache.put(key, out.clone()));
  return out;
}
