// Screenshot mockup routes at desktop and phone size via headless Chrome + CDP device emulation
// (plain --window-size clamps to ~500px on macOS, so phones would render too wide).
// Also fails if any route scrolls horizontally.
// Usage: node scripts/shots.mjs [baseUrl] [only]   (default http://localhost:3100; run `GOOGLE_CLIENT_ID= npm run dev` first)
// SHOTS_OUT=dir writes there instead of docs/ui; `only` keeps routes whose name contains it.
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const base = process.argv[2] ?? "http://localhost:3100";
const out = resolve(process.env.SHOTS_OUT ?? resolve(import.meta.dirname, "../../docs/ui"));
const PORT = +(process.env.SHOTS_PORT ?? 9333);

// Every screen with a design board (spec 012 SC-1). Event screens use the built-in sample event, so no network.
const EV = "/events/2026/SAMPLE";
const ROUTES = [
  ["01-home", "/"],
  ["02-events", "/events"],
  ["03-rankings", EV],
  ["04-matches", `${EV}/matches`],
  ["05-awards", `${EV}/awards`],
  ["06-scout", `${EV}/scout`],
  ["07-picklist", `${EV}/picklist`],
  ["08-datacheck", `${EV}/data`],
  ["09-sync", `${EV}/sync`],
  ["10-team-at-event", `${EV}/team/8167`],
  ["11-match", `${EV}/match/Q1`],
  ["12-scout-start", "/scout"],
  ["13-teams", "/teams"],
  ["13b-leaderboard", "/leaderboard"],
  ["14-team-history", "/teams/23346"],
  ["15-record", "/record"],
  ["16-members", "/space"],
].filter(([n]) => !process.argv[3] || n.includes(process.argv[3]));
const SIZES = [
  { dir: "desktop", width: 1440, height: 900, deviceScaleFactor: 1, mobile: false },
  { dir: "phone", width: 390, height: 844, deviceScaleFactor: 2, mobile: true },
];

const chrome = spawn(CHROME, ["--headless", "--hide-scrollbars", `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${mkdtempSync(join(tmpdir(), "shots-"))}`, "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let target;
for (let i = 0; i < 50 && !target; i++) {
  try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((t) => t.type === "page"); }
  catch { await sleep(200); }
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let id = 0;
const pending = new Map(), waiters = [];
ws.addEventListener("message", ({ data }) => {
  const m = JSON.parse(data);
  if (m.id) pending.get(m.id)?.(m), pending.delete(m.id);
  else waiters.filter((w) => w.method === m.method).forEach((w) => w.resolve());
});
const send = (method, params = {}) => new Promise((res, rej) => {
  const i = ++id;
  pending.set(i, (m) => (m.error ? rej(new Error(`${method}: ${m.error.message}`)) : res(m.result)));
  ws.send(JSON.stringify({ id: i, method, params }));
});
const once = (method) => new Promise((resolve) => waiters.push({ method, resolve }));

await send("Page.enable");
let bad = 0;
try {
  for (const { dir, ...metrics } of SIZES) {
    mkdirSync(`${out}/${dir}`, { recursive: true });
    await send("Emulation.setDeviceMetricsOverride", metrics);
    for (const [name, path] of ROUTES) {
      const loaded = once("Page.loadEventFired");
      await send("Page.navigate", { url: base + path });
      if (!(await Promise.race([loaded.then(() => true), sleep(15000)]))) console.error(`SLOW LOAD ${dir} ${path}`);
      await sleep(800); // fonts + hydration
      const { result } = await send("Runtime.evaluate", {
        // vs the device width: under mobile emulation innerWidth grows to fit overflowing content.
        // Fixed elements and content inside scroll/clip containers don't widen the page, so skip them.
        expression: `Math.max(document.documentElement.scrollWidth, ...[...document.body.querySelectorAll("*")].filter((e) => { for (let p = e; p && p !== document.body; p = p.parentElement) { const c = getComputedStyle(p); if (c.position === "fixed" || (p !== e && c.overflowX !== "visible")) return false; } return true; }).map((e) => Math.round(e.getBoundingClientRect().right))) - ${metrics.width}`,
        returnByValue: true,
      });
      if (typeof result.value !== "number") throw new Error(`overflow check failed on ${path}: ${JSON.stringify(result)}`);
      if (result.value > 0) { bad++; console.error(`OVERFLOW ${dir} ${path}: +${result.value}px`); }
      const h1 = await send("Runtime.evaluate", { expression: "document.querySelector('h1')?.textContent ?? null", returnByValue: true });
      if (!h1.result.value) { bad++; console.error(`NO H1 ${dir} ${path}: error overlay or stale page?`); }
      const shoot = async (file) => {
        const { data } = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
        writeFileSync(file, Buffer.from(data, "base64"));
        console.log(file);
      };
      await shoot(`${out}/${dir}/${name}.png`);
      // Full-length variant for review: re-emulate at the page's full height, then restore.
      const { result: full } = await send("Runtime.evaluate", { expression: "document.documentElement.scrollHeight", returnByValue: true });
      if (full.value > metrics.height) {
        await send("Emulation.setDeviceMetricsOverride", { ...metrics, height: Math.min(full.value, 6000) });
        await sleep(300);
        await shoot(`${out}/${dir}/${name}-full.png`);
        await send("Emulation.setDeviceMetricsOverride", metrics);
      }
    }
  }
} finally {
  ws.close();
  chrome.kill();
}
process.exit(bad ? 1 : 0);
