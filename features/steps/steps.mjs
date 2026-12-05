import { Given, When, Then } from "@cucumber/cucumber";
import { expect } from "@playwright/test";
import { ADMIN_KEY, BASE_URL, KEEP_SECONDS, oldAddress } from "../support/world.mjs";

const TYPING_DELAY = 50; // ms between keys, under the server's 30 keys/second limit

// The sheet's text without the blinking caret.
const sheetText = (page) => page.locator("#sheet").evaluate((el) => el.textContent);

// ---- Who is in the room ---------------------------------------------------

Given("{word} and {word} are in a new room", async function (a, b) {
  this.newRoom();
  await this.join(a);
  await this.join(b);
});

Given("{word} is in a new room", async function (name) {
  this.newRoom();
  await this.join(name);
});

Given("{word} is in a new room on a desktop", async function (name) {
  this.newRoom();
  await this.join(name);
});

Given("{word} is in the room on a phone", async function (name) {
  await this.join(name, { phone: true });
});

When("{word} joins the room", async function (name) {
  await this.join(name);
});

When("{word} leaves the room", async function (name) {
  await this.leave(name);
  await new Promise((r) => setTimeout(r, 300));
});

// ---- Typing -----------------------------------------------------------------

When("{word} types {string}", async function (name, text) {
  const page = this.page(name);
  await page.locator("#scroller").click();
  await page.keyboard.type(text, { delay: TYPING_DELAY });
  // Letters only appear once the server sends them back.
  await expect.poll(() => sheetText(page)).toContain(text);
});

When("{word} presses {word}", async function (name, key) {
  const page = this.page(name);
  await page.keyboard.press(key);
  await page.waitForTimeout(300);
});

When("{word} pastes {string}", async function (name, text) {
  const page = this.page(name);
  await page.evaluate((t) => navigator.clipboard.writeText(t), text);
  await page.locator("#scroller").click();
  await page.keyboard.press("ControlOrMeta+V");
  await page.waitForTimeout(300);
});

When("{word} taps the sheet and types {string}", async function (name, text) {
  const page = this.page(name);
  await page.locator("#scroller").tap();
  await page.keyboard.type(text, { delay: TYPING_DELAY });
  await expect.poll(() => sheetText(page)).toContain(text);
});

// ---- Names ------------------------------------------------------------------

When("{word} changes their name to {string}", async function (name, newName) {
  const page = this.page(name);
  await page.locator("#who .me").click();
  await page.locator("#who input").fill(newName);
  await page.keyboard.press("Enter");
});

When("{word} hovers over the letter {string}", async function (name, letter) {
  await this.page(name).locator("#sheet span[data-u]", { hasText: letter }).first().hover();
});

// ---- Home page --------------------------------------------------------------

Given("a visitor opens the home page", async function () {
  await this.open("visitor", "/");
});

When("the visitor clicks {string}", async function (label) {
  await this.page("visitor").getByRole("button", { name: label }).click();
});

Then("the visitor is in a room with a name like {string}", async function (_example) {
  const page = this.page("visitor");
  await expect(page).toHaveURL(/\/r\/[a-z]+-[a-z]+-\d{2}$/);
  await expect(page.locator("#who .me")).toBeVisible();
});

// ---- What people see --------------------------------------------------------

Then("{word} and {word} see the same sheet", async function (a, b) {
  const pa = this.page(a), pb = this.page(b);
  await expect.poll(async () => (await sheetText(pa)) === (await sheetText(pb)) && (await sheetText(pa)).length > 0).toBe(true);
});

async function sheetReads(world, text) {
  for (const [, { page }] of world.people) {
    await expect.poll(() => sheetText(page)).toBe(text);
  }
}
Then("the sheet reads {string}", async function (text) {
  await sheetReads(this, text);
});
Then("the sheet reads:", async function (text) {
  await sheetReads(this, text);
});

Then("{word} sees the sheet {string}", async function (name, text) {
  await expect.poll(() => sheetText(this.page(name))).toBe(text);
});

Then("{word} sees an empty sheet", async function (name) {
  await expect.poll(() => sheetText(this.page(name))).toBe("");
});

Then("the letters {string} are in {word}'s colour", async function (letters, name) {
  const page = [...this.people.values()][0].page;
  const colour = await this.page(name).locator("#who .me").evaluate((el) => getComputedStyle(el).color);
  const spans = await page.locator("#sheet span[data-u]").evaluateAll((els) =>
    els.map((el) => [el.textContent, getComputedStyle(el).color]));
  const text = spans.map(([t]) => t).join("");
  const at = text.indexOf(letters);
  expect(at, `"${letters}" on the sheet`).toBeGreaterThanOrEqual(0);
  for (const [, c] of spans.slice(at, at + letters.length)) expect(c).toBe(colour);
});

Then("Who's here shows {string} and {string} to {word}", async function (a, b, name) {
  await expect(this.page(name).locator("#who .u")).toHaveText([a, b]);
});

// The tooltip is "<name> · <time>"; these check the name part.
const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
Then("{word} sees the tooltip {string}", async function (name, tooltip) {
  await expect(this.page(name).locator("#sheet span[title]").first())
    .toHaveAttribute("title", new RegExp(`^${esc(tooltip)}( · .+)?$`));
});

Then("{word} sees the tooltip {string} with the time", async function (name, tooltip) {
  await expect(this.page(name).locator("#sheet span[title]").first())
    .toHaveAttribute("title", new RegExp(`^${esc(tooltip)} · \\d{2}:\\d{2}$`));
});

Then("the letters {string} are in the colour {word} sees for them", async function (letters, viewer) {
  const colours = async (page) => {
    const spans = await page.locator("#sheet span[data-u]").evaluateAll((els) =>
      els.map((el) => [el.textContent, getComputedStyle(el).color]));
    const at = spans.map(([t]) => t).join("").indexOf(letters);
    return spans.slice(at, at + letters.length).map(([, c]) => c);
  };
  const expected = await colours(this.page(viewer));
  for (const [name, { page }] of this.people) {
    expect(await colours(page), `${name}'s screen`).toEqual(expected);
  }
});

// ---- Getting started --------------------------------------------------------

Then("{word} reads {string}", async function (name, text) {
  await expect(this.page(name).getByText(text).first()).toBeVisible();
});

Then("{word} no longer sees a hint", async function (name) {
  const page = this.page(name);
  await expect(page.locator("#alone")).toBeHidden();
  await expect(page.locator("#empty")).toBeHidden();
});

// ---- Phone keyboards that compose words --------------------------------------
// Gboard and similar keyboards send each letter as an update to a word "in
// composition", committed only on space or Enter. Chromium's IME input
// reproduces exactly those events.

async function ime(world, name) {
  const p = world.people.get(name);
  p.cdp ??= await p.context.newCDPSession(p.page);
  return p.cdp;
}

When("{word} taps the sheet and starts a word {string} on the phone keyboard", async function (name, word) {
  const page = this.page(name);
  await page.locator("#scroller").tap();
  const cdp = await ime(this, name);
  let part = "";
  for (const ch of word) {
    part += ch;
    await cdp.send("Input.imeSetComposition", { text: part, selectionStart: part.length, selectionEnd: part.length });
    await page.waitForTimeout(TYPING_DELAY);
  }
  this.composing = word;
});

Then("{word} sees the sheet {string} before {word} finishes the word", async function (viewer, text, _typist) {
  await expect.poll(() => sheetText(this.page(viewer))).toBe(text);
});

When("{word} finishes the word with a space", async function (name) {
  const cdp = await ime(this, name);
  await cdp.send("Input.insertText", { text: this.composing + " " });
  await this.page(name).waitForTimeout(300);
});

When(/^the phone keyboard corrects the word to "([^"]*)" as \w+ presses (?:space|"[^"]*")$/, async function (text) {
  const [name] = [...this.people.entries()].find(([, p]) => p.cdp);
  const cdp = await ime(this, name);
  await cdp.send("Input.insertText", { text });
  await this.page(name).waitForTimeout(300);
});

// ---- Time marks ---------------------------------------------------------------

Given("{word} and {word} are in a new room where a pause is {int} seconds", async function (a, b, s) {
  this.newRoom(`?pause=${s}`);
  await this.join(a);
  await this.join(b);
});

Given("{word} is in a new room where a pause is {int} seconds", async function (name, s) {
  this.newRoom(`?pause=${s}`);
  await this.join(name);
});

When("nobody types for {int} seconds", async function (s) {
  await new Promise((r) => setTimeout(r, s * 1000));
});

Then("{word} sees {int} time mark(s)", async function (name, n) {
  const marks = this.page(name).locator("#sheet .stamp");
  await expect(marks).toHaveCount(n);
  for (const t of await marks.evaluateAll((els) => els.map((el) => el.dataset.time))) {
    expect(t).toMatch(/^\d{2}:\d{2}$/);
  }
});

// The text from a mark to the end of that line.
const lineAfter = (mark) => {
  let text = "";
  for (let n = mark.nextSibling; n && n.textContent !== "\n" && !n.classList?.contains("stamp"); n = n.nextSibling) {
    text += n.textContent;
  }
  return text;
};

Then("the time mark is above the line {string}", async function (line) {
  for (const [, { page }] of this.people) {
    await expect.poll(() => page.locator("#sheet .stamp").first().evaluate(lineAfter)).toBe(line);
  }
});

Then("the last time mark is above the line {string}", async function (line) {
  for (const [, { page }] of this.people) {
    await expect.poll(() => page.locator("#sheet .stamp").last().evaluate(lineAfter)).toBe(line);
  }
});

// ---- Leaving a room -----------------------------------------------------------

When("{word} clicks {string} in the header", async function (name, label) {
  await this.page(name).locator("header").getByRole("link", { name: label }).click();
});

When("{word} tabs to {string} in the header and presses Enter", async function (name, label) {
  const page = this.page(name);
  const link = page.locator("header").getByRole("link", { name: label });
  for (let i = 0; i < 10 && !(await link.evaluate((el) => el === document.activeElement)); i++) {
    await page.keyboard.press("Tab");
  }
  await expect(link).toBeFocused();
  // Wait for the page it opens, so the screenshot after this step is not taken mid-navigation.
  const href = await link.evaluate((el) => el.href);
  await Promise.all([page.waitForURL(href, { waitUntil: "load" }), page.keyboard.press("Enter")]);
});

When("{word} taps {string} in the header", async function (name, label) {
  await this.page(name).locator("header").getByRole("link", { name: label }).tap();
});

Then("{word} is on the home page", async function (name) {
  const page = this.page(name);
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("button", { name: "New sheet" })).toBeVisible();
});

Then("Who's here shows only {word} to {word}", async function (who, viewer) {
  await expect(this.page(viewer).locator("#who .u")).toHaveText([`${who} (you)`]);
});

// ---- Source code ------------------------------------------------------------

Then("the visitor sees a {string} link to {string}", async function (label, url) {
  const link = this.page("visitor").getByRole("link", { name: label });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("href", url);
});

Then("{word} sees a {string} link to {string} in the header", async function (name, label, url) {
  const link = this.page(name).locator("header").getByRole("link", { name: label });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("href", url);
});

Then("{word} sees the GitHub mark on the same row as the Share button", async function (name) {
  const page = this.page(name);
  const gh = await page.locator("header .gh").boundingBox();
  const share = await page.locator("#share").boundingBox();
  const mid = (b) => b.y + b.height / 2;
  expect(Math.abs(mid(gh) - mid(share))).toBeLessThan(4);
});

// ---- Usage stats --------------------------------------------------------------

/** An hour bucket as Analytics Engine prints it: "2026-12-04 19:00:00" (UTC). */
const hourAgo = (hours) => new Date(Date.now() - hours * 3600e3).toISOString().slice(0, 13).replace("T", " ") + ":00:00";

Given("in the last hour {int} people joined a room and {int} of them typed {int} keystrokes",
  function (people, typed, strokes) {
    this.stats ??= { configured: true, rows: [] };
    this.stats.rows.push(
      { t: hourAgo(0), kind: "visit", n: people, typed, strokes, seconds: 600, peak: 0 },
      { t: hourAgo(0), kind: "room", n: 1, typed: 1, strokes, seconds: 600, peak: 2 },
    );
  });

Given("{int} days ago a room had {int} people at once", function (days, peak) {
  this.stats ??= { configured: true, rows: [] };
  this.stats.rows.push({ t: hourAgo(days * 24), kind: "room", n: 1, typed: 0, strokes: 0, seconds: 60, peak });
});

When("{word} opens the stats page", async function (name) {
  await this.open(name, "/stats", { stats: this.stats ?? { configured: true, rows: [] } });
});

When("{word} opens the stats page on a server without stats", async function (name) {
  await this.open(name, "/stats");
});

When("{word} picks {string}", async function (name, label) {
  await this.page(name).getByRole("button", { name: label }).click();
});

Then(/^(\w+) sees (\d+) (rooms|people joined|of them typed|keystrokes|most at once|came back to a sheet|sheets erased)$/, async function (name, n, what) {
  const tile = this.page(name).locator(".tile", { hasText: what });
  await expect(tile.locator("b")).toHaveText(String(n));
});

Given("{int} hours ago someone came back to a sheet that still had letters", function (hours) {
  this.stats ??= { configured: true, rows: [] };
  this.stats.rows.push(
    { t: hourAgo(hours), kind: "room", n: 1, typed: 0, strokes: 0, seconds: 60, peak: 1, returned: 1 },
  );
});

Given("yesterday {int} sheets were erased", function (n) {
  this.stats ??= { configured: true, rows: [] };
  this.stats.rows.push({ t: hourAgo(24), kind: "sheet", n, typed: 0, strokes: 0, seconds: 0, peak: 0 });
});

// ---- Keeping the sheet --------------------------------------------------------

When("nobody comes by for longer than a sheet is kept", async function () {
  await new Promise((r) => setTimeout(r, (KEEP_SECONDS + 3) * 1000));
});

// ---- Tearing off the sheet ----------------------------------------------------

async function unlock(world, name, key) {
  const page = await world.open(name, "/admin");
  await page.getByLabel("Admin key").fill(key);
  await page.getByRole("button", { name: "unlock this browser" }).click();
  return page;
}

When("{word} unlocks the admin page with the key {string}", async function (name, key) {
  await unlock(this, name, key);
});

When("{word} unlocks the admin page with the right key", async function (name) {
  await unlock(this, name, ADMIN_KEY);
});

Given("{word}, with the admin key, and {word} are in a new room", async function (admin, other) {
  this.newRoom();
  const page = await unlock(this, admin, ADMIN_KEY);
  await expect(page.getByText("This browser is unlocked.")).toBeVisible();
  await page.goto(`${BASE_URL}/r/${this.room}`);
  await page.locator("#who .me").waitFor();
  await this.join(other);
});

When("{word} tears off the sheet", async function (name) {
  const page = this.page(name);
  await page.getByRole("button", { name: "Tear off the sheet" }).click();
  await page.getByRole("button", { name: "tear off", exact: true }).click();
});

When("{word} starts to tear off the sheet but keeps it", async function (name) {
  const page = this.page(name);
  await page.getByRole("button", { name: "Tear off the sheet" }).click();
  await expect(page.getByText("Tear off this sheet?")).toBeVisible();
  await page.getByRole("button", { name: "keep it" }).click();
  await expect(page.getByText("Tear off this sheet?")).toBeHidden();
});

Then("{word} sees no tear off button", async function (name) {
  await expect(this.page(name).getByRole("button", { name: "Tear off the sheet" })).toBeHidden();
});

Then("{word} sees a tear off button", async function (name) {
  await expect(this.page(name).getByRole("button", { name: "Tear off the sheet" })).toBeVisible();
});

// ---- Site icon ----------------------------------------------------------------

Given(/^a visitor opens (a room|the stats page|the admin page)$/, async function (where) {
  const path = { "a room": "/r/quiet-brass-relay", "the stats page": "/stats", "the admin page": "/admin" }[where];
  await this.open("visitor", path);
});

/** Fetches `href` (relative to the visitor's page) and checks it is served as `type`. */
async function served(page, href, type) {
  const res = await page.request.get(new URL(href, page.url()).href);
  expect(res.status(), href).toBe(200);
  expect(res.headers()["content-type"], href).toContain(type);
  return res;
}

Then("the tab shows the Morkrum icon", async function () {
  const page = this.page("visitor");
  const svg = page.locator('head link[rel="icon"][type="image/svg+xml"]');
  await expect(svg).toHaveAttribute("href", "/favicon.svg");
  const body = await (await served(page, "/favicon.svg", "image/svg+xml")).text();
  // Punched tape: four rows of holes, one ink per row.
  expect(new Set(body.match(/fill="#[0-9a-f]{6}"/g)).size).toBeGreaterThanOrEqual(5);
  await expect(page.locator('head link[rel="icon"][sizes="32x32"]')).toHaveAttribute("href", "/favicon.ico");
  await served(page, "/favicon.ico", "image/");
});

Then("the page offers a home-screen icon", async function () {
  const page = this.page("visitor");
  const href = await page.locator('head link[rel="apple-touch-icon"]').getAttribute("href");
  await served(page, href, "image/png");
});

Then("the app manifest names Morkrum with icons of {int} and {int} pixels", async function (a, b) {
  const page = this.page("visitor");
  const href = await page.locator('head link[rel="manifest"]').getAttribute("href");
  const manifest = await (await served(page, href, "")).json();
  expect(manifest.name).toBe("Morkrum");
  for (const size of [a, b]) {
    const icon = manifest.icons.find((i) => i.sizes === `${size}x${size}`);
    expect(icon, `${size}px icon`).toBeTruthy();
    await served(page, icon.src, "image/png");
  }
});

// ---- The on-screen keyboard -------------------------------------------------

When("{word} types a long letter of {int} lines", async function (name, lines) {
  const page = this.page(name);
  await page.locator("#scroller").click();
  for (let i = 1; i <= lines; i++) await page.keyboard.type(`${i}\n`, { delay: 50 });
  await expect.poll(() => sheetText(page)).toContain(`${lines}\n`);
});

When("{word} taps the sheet and the keyboard covers the bottom half of the screen", async function (name) {
  const page = this.page(name);
  await page.locator("#scroller").tap();
  await page.evaluate(() => window.openKeyboard(0.5));
  await page.waitForTimeout(400);
});

Then("{word} sees the header and the line being typed above the keyboard", async function (name) {
  const page = this.page(name);
  const seen = await page.evaluate(() => {
    const vv = window.visualViewport;
    const top = vv.offsetTop, bottom = vv.offsetTop + vv.height;  // the part not under the keyboard
    const inView = (el) => { const r = el.getBoundingClientRect(); return r.top >= top - 1 && r.bottom <= bottom + 1; };
    return { header: inView(document.querySelector("header")), caret: inView(document.getElementById("caret")) };
  });
  expect(seen, "header and caret inside the visible area").toEqual({ header: true, caret: true });
});

When("{word} scrolls back to the top of the sheet", async function (name) {
  const page = this.page(name);
  await page.locator("#scroller").evaluate((el) => { el.scrollTop = 0; });
});

When("{word} makes the window shorter", async function (name) {
  const page = this.page(name);
  const { width, height } = page.viewportSize();
  await page.setViewportSize({ width, height: height - 100 });
  await page.waitForTimeout(400);
});

Then("{word} still sees the top of the sheet", async function (name) {
  await expect.poll(() => this.page(name).locator("#scroller").evaluate((el) => el.scrollTop)).toBe(0);
});

// ---- The old address ------------------------------------------------------

When("someone opens {string} on the old address", async function (path) {
  this.response = await fetch(`http://${await oldAddress()}${path}`, { redirect: "manual" });
});

When("the checks after a deploy open {string} on the old address", async function (path) {
  this.response = await fetch(`http://${await oldAddress()}${path}`, { redirect: "manual", headers: { "X-Morkrum-Stay": "1" } });
});

Then("they are sent to {string}", function (url) {
  // 302, not 301: browsers don't remember it, so the old address can be given back later.
  expect(this.response.status).toBe(302);
  expect(this.response.headers.get("location")).toBe(url);
});

Then("it is not sent anywhere else", function () {
  expect(this.response.status).not.toBe(301);
  expect(this.response.status).not.toBe(302);
  expect(this.response.headers.get("location")).toBeNull();
});

When("a tab on the old address connects to the room {string}", async function (room) {
  const ws = new WebSocket(`ws://${await oldAddress()}/ws/${room}`);
  this.opened = await new Promise((resolve) => {
    ws.onopen = () => { ws.close(); resolve(true); };
    ws.onerror = () => resolve(false);
  });
});

Then("the connection opens", function () {
  expect(this.opened).toBe(true);
});
