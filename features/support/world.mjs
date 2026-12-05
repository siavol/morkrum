import { spawn } from "node:child_process";
import {
  setWorldConstructor, World, BeforeAll, AfterAll, After, AfterStep, setDefaultTimeout, Status,
} from "@cucumber/cucumber";
import { chromium, devices } from "@playwright/test";

setDefaultTimeout(30_000);

const PORT = process.env.PORT ?? "8799";
// In the specs a sheet is kept for KEEP_SECONDS after its last keystroke instead of 30 days.
export const KEEP_SECONDS = 8;
export const ADMIN_KEY = "spec-admin-key";
// Point BASE_URL at a running server (or a deployed one) to skip starting wrangler.
export const BASE_URL = process.env.BASE_URL ?? `http://localhost:${PORT}`;
// The smoke specs run against the old workers.dev address (the new one challenges GitHub's
// runners as bots); this header tells it not to send the browser to the new address.
export const STAY_HEADERS = process.env.STAY_ON_OLD_ADDRESS ? { "X-Morkrum-Stay": "1" } : {};

let server, oldServer, browser;

// The old address (morkrum.siavol.workers.dev) can't be reached locally, so a second
// `wrangler dev` pretends to be it: --local-upstream sets the hostname the Worker sees.
const OLD_PORT = String(Number(PORT) + 1);
export async function oldAddress() {
  oldServer ??= startWrangler(OLD_PORT, ["--local-upstream", "morkrum.siavol.workers.dev"]);
  await oldServer;
  return `localhost:${OLD_PORT}`;
}

BeforeAll(async function () {
  if (!process.env.BASE_URL) server = await startWrangler();
  // CHROME_PATH lets you use an installed Chrome instead of `npx playwright install chromium`.
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
});

AfterAll(async function () {
  await browser?.close();
  // wrangler starts workerd children: stop the whole process group.
  if (server) process.kill(-server.pid, "SIGTERM");
  if (oldServer) process.kill(-(await oldServer).pid, "SIGTERM");
});

class SheetWorld extends World {
  people = new Map();   // name -> { context, page }
  room = null;

  /** A fresh room; `query` (like "?pause=3") is added to everyone's link. */
  newRoom(query = "") {
    this.room = `test-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e4)}`;
    this.query = query;
  }

  /** Opens a fresh browser for `name` in the current room. */
  async join(name, opts) {
    const page = await this.open(name, `/r/${this.room}${this.query ?? ""}`, opts);
    // Joined once the server has greeted us and our name is listed.
    await page.locator("#who .me").waitFor();
    return page;
  }

  /** Opens a fresh browser for `name` at `path`. */
  async open(name, path, { phone = false, stats } = {}) {
    const context = await browser.newContext(
      { ...(phone ? phoneOptions() : { viewport: { width: 900, height: 360 } }), extraHTTPHeaders: STAY_HEADERS },
    );
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE_URL });
    // `stats` stands in for the usage data Cloudflare would return.
    if (stats) await context.route("**/api/stats", (route) => route.fulfill({ json: stats }));
    if (phone) await context.addInitScript(overlayKeyboard);
    const page = await context.newPage();
    await page.goto(BASE_URL + path);
    this.people.set(name, { context, page });
    return page;
  }

  page(name) {
    const p = this.people.get(name);
    if (!p) throw new Error(`${name} is not in the room`);
    return p.page;
  }

  async leave(name) {
    await this.people.get(name)?.context.close();
    this.people.delete(name);
  }

  async screenshots() {
    for (const [name, { page }] of this.people) {
      if (page.isClosed()) continue;
      this.attach(`${name}'s screen`, "text/plain");
      this.attach(await page.screenshot(), "image/png");
    }
  }
}
setWorldConstructor(SheetWorld);

// A picture of every screen after each action and each check.
AfterStep(async function ({ pickleStep, result }) {
  if (pickleStep.type !== "Context" || result.status === Status.FAILED) await this.screenshots();
});

After(async function () {
  for (const name of [...this.people.keys()]) await this.leave(name);
});

function startWrangler(port = PORT, extra = []) {
  return new Promise((resolve, reject) => {
    const proc = spawn("npx", ["wrangler", "dev", "--port", port, "--show-interactive-dev-session=false",
      "--var", `KEEP_SECONDS:${KEEP_SECONDS}`, "--var", `ADMIN_TOKEN:${ADMIN_KEY}`, ...extra], {
      env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
      stdio: ["ignore", "pipe", "pipe"],
      detached: true, // own process group, so AfterAll can stop wrangler and workerd together
    });
    let out = "";
    const onData = (d) => {
      out += d;
      if (out.includes("Ready on")) resolve(proc);
    };
    proc.stdout.on("data", onData);
    proc.stderr.on("data", onData);
    proc.on("exit", (code) => reject(new Error(`wrangler dev exited (${code}):\n${out}`)));
  });
}

// A phone-sized touch screen (Chromium only, so no defaultBrowserType).
function phoneOptions() {
  const { defaultBrowserType, ...phone } = devices["Pixel 7"];
  return phone;
}

// Safari and in-app browsers (X, Instagram...) don't shrink the page when the
// on-screen keyboard opens: it covers the bottom of the page, and the browser
// pans the page up so the focused field is visible. Headless Chromium has no
// keyboard, so this stands in for one: `window.openKeyboard(fraction)` makes
// the visible area (window.visualViewport) shorter and panned, as those
// browsers do, while the page's own size stays the same.
function overlayKeyboard() {
  const real = window.visualViewport;
  const fake = new EventTarget();
  let keyboard = 0;
  Object.defineProperties(fake, {
    width: { get: () => real.width },
    height: { get: () => real.height - keyboard },
    offsetLeft: { get: () => 0 },
    offsetTop: { get: () => keyboard },   // panned up by the keyboard's height
    pageLeft: { get: () => window.scrollX },
    pageTop: { get: () => window.scrollY + keyboard },
    scale: { get: () => 1 },
    onresize: { value: null, writable: true },
    onscroll: { value: null, writable: true },
  });
  Object.defineProperty(window, "visualViewport", { get: () => fake, configurable: true });
  window.openKeyboard = (fraction) => {
    keyboard = Math.round(real.height * fraction);
    fake.dispatchEvent(new Event("resize"));
    fake.dispatchEvent(new Event("scroll"));
  };
}
