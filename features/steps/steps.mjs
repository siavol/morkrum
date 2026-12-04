import { Given, When, Then } from "@cucumber/cucumber";
import { expect } from "@playwright/test";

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

Then("{word} sees the tooltip {string}", async function (name, tooltip) {
  await expect(this.page(name).locator("#sheet span[title]").first()).toHaveAttribute("title", tooltip);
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

Then(/^(\w+) sees (\d+) (rooms|people joined|of them typed|keystrokes|most at once)$/, async function (name, n, what) {
  const tile = this.page(name).locator(".tile", { hasText: what });
  await expect(tile.locator("b")).toHaveText(String(n));
});
