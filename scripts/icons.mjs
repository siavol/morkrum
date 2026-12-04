// Draws the PNG icons from public/favicon.svg: `npm run icons`.
// Run it again after changing the SVG, and commit the PNGs it writes.
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const svg = readFileSync("public/favicon.svg", "utf8");
// Home-screen icons fill the whole square: the phone rounds the corners itself.
const square = svg.replace(/ rx="[\d.]+"/, "");
const icons = [
  { file: "apple-touch-icon.png", size: 180, svg: square },
  { file: "icon-192.png", size: 192, svg: square },
  { file: "icon-512.png", size: 512, svg: square },
];

/** An .ico file holding the given PNGs (browsers still ask for /favicon.ico). */
function ico(pngs) {
  const head = Buffer.alloc(6 + 16 * pngs.length);
  head.writeUInt16LE(1, 2); head.writeUInt16LE(pngs.length, 4);
  let offset = head.length;
  pngs.forEach(({ size, png }, i) => {
    const e = 6 + 16 * i;
    head.writeUInt8(size % 256, e); head.writeUInt8(size % 256, e + 1);
    head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(png.length, e + 8); head.writeUInt32LE(offset, e + 12);
    offset += png.length;
  });
  return Buffer.concat([head, ...pngs.map((p) => p.png)]);
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
const page = await browser.newPage();
async function draw(svg, size) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>*{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
  return page.screenshot({ omitBackground: true });
}
for (const { file, size, svg } of icons) {
  writeFileSync(`public/${file}`, await draw(svg, size));
  console.log(`public/${file}`);
}
const small = [];
for (const size of [16, 32, 48]) small.push({ size, png: await draw(svg, size) });
writeFileSync("public/favicon.ico", ico(small));
console.log("public/favicon.ico");
await browser.close();
