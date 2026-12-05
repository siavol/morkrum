import { DurableObject } from "cloudflare:workers";

export interface Env {
  ROOM: DurableObjectNamespace<Room>;
  ASSETS: Fetcher;
  /** Usage counters (Workers Analytics Engine). Never gets what people typed or room names. */
  USAGE?: AnalyticsEngineDataset;
  /** For /api/stats: an API token with Account Analytics Read, and the account id. */
  STATS_TOKEN?: string;
  ACCOUNT_ID?: string;
  /** For tearing off a room's sheet by hand (POST /api/rooms/<name>/tear-off). */
  ADMIN_TOKEN?: string;
  /** How long a sheet is kept after its last keystroke, in seconds. Default 30 days; the specs make it short. */
  KEEP_SECONDS?: string;
}

const ROOM_NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;

/** The live site. Pages opened on the old workers.dev address are sent here. */
const HOME = "https://morkrum.storks.cloud";
const OLD_HOST = "morkrum.siavol.workers.dev";
const STAY_HEADER = "X-Morkrum-Stay";

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    // Old links (tweets, bookmarks) open the same page on the new address. Only page loads move:
    // a tab still open on the old address keeps its WebSocket and API calls working.
    // The smoke specs after a deploy ask to stay (STAY_HEADER): the new address sits behind the
    // zone's bot protection, which challenges GitHub's runners, while workers.dev does not.
    if (url.hostname === OLD_HOST && request.method === "GET" && !url.pathname.startsWith("/ws/") && !url.pathname.startsWith("/api/")
        && !request.headers.has(STAY_HEADER)) {
      return Response.redirect(HOME + url.pathname + url.search, 302);
    }
    if (url.pathname === "/api/stats") return stats(request, env, ctx);
    if (url.pathname === "/api/admin") return admin(request, env) ?? new Response(null, { status: 204 });
    const tear = url.pathname.match(/^\/api\/rooms\/([^/]+)\/tear-off$/);
    if (tear) return tearOff(request, env, decodeURIComponent(tear[1]).toLowerCase());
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
const KEEP_DAYS = 30;          // a sheet is kept this long after its last keystroke
const FLUSH_MS = 5000;         // keystrokes are written to storage in batches this often
const MAX_CHUNKS = 200;        // past this many stored batches, they are packed into fewer
const PACK = 5000;             // keystrokes per packed batch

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
 * One Room per sheet. The order in which this single-threaded object receives
 * keystrokes is the order on the sheet. The sheet is also written to the
 * object's own SQLite storage, in batches, so it outlives empty rooms: a link
 * posted somewhere still shows the talk to someone who comes days later.
 * An alarm erases the sheet once nobody has typed for KEEP_DAYS.
 *
 * Stored: the keystrokes (in batches as JSON), and the names and inks of the
 * people who typed them. Nothing about anyone who only looked.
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
  /** Random per sheet: made with its first letter, gone when the sheet is erased. Never the room name. */
  private sheetId = "";
  private born = 0;            // ms, the sheet's first letter
  /** The sheet already had letters when this opening began: someone came back to it. */
  private returned = false;
  private peak = 0;
  private people = 0;
  /** Strokes not yet written to storage. */
  private pending: Stroke[] = [];
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  /** Ids of people with letters on the sheet: only they are stored. */
  private typed = new Set<number>();
  private lastStroke = 0;      // ms
  /** Someone with letters on the sheet changed their name: store it with the next flush. */
  private renamed = false;
  /** Set while the sheet is being erased: leaving must not write it back. */
  private erasing = false;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => this.load());
  }

  private get sql() {
    return this.ctx.storage.sql;
  }

  private get keepMs(): number {
    const s = Number(this.env.KEEP_SECONDS);
    return (s > 0 ? s : KEEP_DAYS * 86400) * 1000;
  }

  private load() {
    this.sql.exec("CREATE TABLE IF NOT EXISTS chunks (id INTEGER PRIMARY KEY, data TEXT NOT NULL)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)");
    const meta = this.sql.exec<{ v: string }>("SELECT v FROM meta WHERE k = 'state'").toArray()[0];
    if (!meta) return;
    const state = JSON.parse(meta.v) as {
      seq: number; nextId: number; nextColor: number; lastStroke: number; room?: string;
      sheetId?: string; born?: number;
      authors: ReturnType<typeof public_>[];
    };
    this.seq = state.seq;
    this.nextId = state.nextId;
    this.nextColor = state.nextColor;
    this.lastStroke = state.lastStroke;
    this.sheetId = state.sheetId ?? "";
    this.born = state.born ?? 0;
    this.room = state.room ?? this.room;
    for (const a of state.authors) {
      this.authors.set(a.u, a);
      this.typed.add(a.u);
    }
    for (const row of this.sql.exec<{ data: string }>("SELECT data FROM chunks ORDER BY id")) {
      for (const stroke of JSON.parse(row.data) as Stroke[]) this.log.push(stroke);
    }
    if (this.log.length > MAX_LOG) this.log.splice(0, this.log.length - MAX_LOG);
  }

  /** Writes the strokes typed since the last flush, and pushes the erase alarm back. */
  private async flush() {
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = null;
    if (this.pending.length === 0 && !this.renamed) return;
    const batch = this.pending;
    this.pending = [];
    this.renamed = false;
    if (batch.length) this.sql.exec("INSERT INTO chunks (data) VALUES (?)", JSON.stringify(batch));
    const chunks = this.sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM chunks").one().n;
    if (chunks > MAX_CHUNKS) this.pack();
    this.sql.exec(
      "INSERT OR REPLACE INTO meta (k, v) VALUES ('state', ?)",
      JSON.stringify({
        seq: this.seq, nextId: this.nextId, nextColor: this.nextColor, lastStroke: this.lastStroke,
        sheetId: this.sheetId, born: this.born, room: this.room, authors: [...this.typed].map((id) => this.authors.get(id)).filter(Boolean),
      }),
    );
    // One alarm is enough: when it fires early (people kept typing), it sets itself
    // again for the new due time. setAlarm costs a row written, so not every flush.
    if ((await this.ctx.storage.getAlarm()) === null) {
      await this.ctx.storage.setAlarm(this.lastStroke + this.keepMs);
    }
  }

  /** Rewrites the stored sheet as a few big batches (also drops what MAX_LOG cut off). */
  private pack() {
    this.sql.exec("DELETE FROM chunks");
    for (let i = 0; i < this.log.length; i += PACK) {
      this.sql.exec("INSERT INTO chunks (data) VALUES (?)", JSON.stringify(this.log.slice(i, i + PACK)));
    }
  }

  /** Nobody has typed for KEEP_DAYS: tear off the sheet. */
  async alarm() {
    const due = this.lastStroke + this.keepMs;
    if (Date.now() < due) {
      // People typed since this alarm was set: check again at the new due time.
      await this.ctx.storage.setAlarm(due);
      return;
    }
    this.event("sheet_expired", { sheet: this.log.length });
    // Anyone still looking reconnects to a blank sheet. (4001: no "torn off" notice.)
    this.disconnectAll(4001, "The sheet expired");
    await this.erase("expired");
  }

  /** Tear off the sheet now, for everyone (by hand, with ADMIN_TOKEN). */
  async tearOff(): Promise<number> {
    const n = this.log.length;
    this.event("sheet_torn_off", { sheet: n });
    this.disconnectAll(4000, "The sheet was torn off");
    await this.erase("torn");
    return n;
  }

  /** Close every socket, counting each visit as a normal leave would, but storing nothing. */
  private disconnectAll(code: number, reason: string) {
    this.erasing = true;
    try {
      for (const ws of [...this.users.keys()]) {
        this.leave(ws);
        try { ws.close(code, reason); } catch {}
      }
    } finally {
      this.erasing = false;
    }
  }

  private async erase(why: "expired" | "torn") {
    if (this.sheetId) {
      // One point per sheet when it goes: how many letters it held and how long it lived.
      this.count("sheet", [this.log.length, Math.round((Date.now() - this.born) / 1000)], why, this.sheetId);
    }
    this.sheetId = "";
    this.born = 0;
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = null;
    this.pending = [];
    this.log = [];
    this.authors.clear();
    this.typed.clear();
    this.seq = 0;
    this.nextColor = 0;
    this.lastStroke = 0;
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    this.load(); // recreate the empty tables
  }

  async fetch(request: Request): Promise<Response> {
    this.room = request.headers.get("X-Room") ?? this.room;
    if (this.users.size === 0) {
      this.opened = Date.now();
      this.strokes = 0;
      this.visitId = crypto.randomUUID();
      this.returned = this.log.length > 0;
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
      hello: {
        you: user.id, users: this.roster(), authors: [...this.authors.values()], log: this.log,
        keep: Math.round(this.keepMs / 1000),
      },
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
      this.pending.push(stroke);
      this.typed.add(user.id);
      this.lastStroke = Date.now();
      if (!this.sheetId) {
        this.sheetId = crypto.randomUUID();
        this.born = this.lastStroke;
      }
      this.flushTimer ??= setTimeout(() => this.flush(), FLUSH_MS);
      this.broadcast({ s: stroke[0], u: stroke[1], k: stroke[2], t: stroke[3] });
    } else if (typeof msg.name === "string") {
      const name = cleanName(msg.name);
      if (!name || name === user.name) return;
      const old = user.name;
      user.name = this.freeName(name, user);
      this.authors.set(user.id, public_(user));
      if (this.typed.has(user.id)) {
        this.renamed = true;
        this.flushTimer ??= setTimeout(() => this.flush(), FLUSH_MS);
      }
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
      this.count("room", [this.strokes, roomSeconds, this.peak, this.people, this.returned ? 1 : 0]);
      // Last one out: make sure everything typed is on disk. The sheet stays.
      if (!this.erasing) this.ctx.waitUntil(this.flush());
    }
    // Someone who only looked leaves no trace.
    if (!this.typed.has(user.id)) this.authors.delete(user.id);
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
   * One data point for usage stats: a kind and numbers only. Indexed by the
   * sheet's random id once it has letters (so visits to one sheet over days
   * group together), else by the random id of this opening.
   * visit doubles: [keystrokes, seconds]
   * room  doubles: [keystrokes, seconds, peak people at once, people in total, came back to a sheet 0/1]
   * sheet doubles: [letters on it, seconds it lived]; blob2: "expired" or "torn"
   */
  private count(kind: "visit" | "room" | "sheet", doubles: number[], why = "", id = this.sheetId || this.visitId) {
    try {
      this.env.USAGE?.writeDataPoint({ indexes: [id], blobs: why ? [kind, why] : [kind], doubles });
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
  MAX(double3) AS peak,
  SUM(_sample_interval * double5) AS returned
FROM ${DATASET}
WHERE timestamp > NOW() - INTERVAL '90' DAY
GROUP BY t, kind
ORDER BY t
FORMAT JSON`;

export interface StatsRow {
  t: string; kind: string; n: number; strokes: number; seconds: number; typed: number; peak: number;
  returned: number;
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
    returned: Number(r.returned) || 0,
  }));
  const out = json({ configured: true, rows });
  ctx.waitUntil(cache.put(key, out.clone()));
  return out;
}

// ---------------------------------------------------------------------------
// POST /api/rooms/<name>/tear-off with "Authorization: Bearer <ADMIN_TOKEN>":
// erase a room's sheet now, for when something on it must go.

/** null if the request carries the admin key, else the response that refuses it. */
function admin(request: Request, env: Env): Response | null {
  if (!env.ADMIN_TOKEN) return new Response("Not configured", { status: 404 });
  const given = new TextEncoder().encode(request.headers.get("Authorization") ?? "");
  const wanted = new TextEncoder().encode(`Bearer ${env.ADMIN_TOKEN}`);
  if (given.byteLength !== wanted.byteLength || !crypto.subtle.timingSafeEqual(given, wanted)) {
    return new Response("Forbidden", { status: 403 });
  }
  return null;
}

async function tearOff(request: Request, env: Env, room: string): Promise<Response> {
  if (request.method !== "POST") return new Response("Use POST", { status: 405 });
  const refused = admin(request, env);
  if (refused) return refused;
  if (!ROOM_NAME.test(room)) return new Response("Bad room name", { status: 404 });
  const strokes = await env.ROOM.get(env.ROOM.idFromName(room)).tearOff();
  return Response.json({ room, strokes });
}
