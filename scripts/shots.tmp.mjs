// Capturas temporárias (Chrome headless + CDP). Apagar depois do uso.
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BASE = "http://localhost:3100";
const OUT = join(tmpdir(), "fis-shots");
mkdirSync(OUT, { recursive: true });
const profile = join(tmpdir(), `fis-chrome-profile-${Date.now()}`);
const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", [
  "--headless=new", "--remote-debugging-port=9334", `--user-data-dir=${profile}`, "--window-size=1366,900", "--hide-scrollbars", "about:blank",
], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
for (let i = 0; i < 40 && !ws; i++) {
  await sleep(250);
  try {
    const list = await (await fetch("http://127.0.0.1:9334/json/list")).json();
    const page = list.find((t) => t.type === "page");
    if (page) ws = new WebSocket(page.webSocketDebuggerUrl);
  } catch { /* subindo */ }
}
await new Promise((r) => ws.addEventListener("open", r));
let id = 0;
const pending = new Map();
ws.addEventListener("message", (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evaluate = async (expr) => (await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;
const go = async (url) => { await send("Page.navigate", { url }); await sleep(3500); };
const shot = async (name) => { const { data } = (await send("Page.captureScreenshot", { format: "png" })).result; writeFileSync(join(OUT, name + ".png"), Buffer.from(data, "base64")); };

await send("Page.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 1366, height: 900, deviceScaleFactor: 1, mobile: false });
await send("Network.enable"); await send("Network.clearBrowserCookies");
await go(`${BASE}/login`);
await evaluate(`localStorage.setItem("fis:theme","light"); document.documentElement.setAttribute("data-theme","light")`);
await shot("login-light");
await evaluate(`(() => {
  const set = (el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); };
  set(document.querySelector('input[type=email]'), ${JSON.stringify(process.env.LOGIN_USER)});
  set(document.querySelector('input[name=password]'), ${JSON.stringify(process.env.LOGIN_PASS)});
  document.querySelector('button[type=submit]').click();
})()`);
await sleep(5000);
await go(`${BASE}/dashboard`);
await shot("home-light");
await evaluate(`document.querySelector('button[aria-label^="Abrir busca"]').click()`);
await sleep(800);
await evaluate(`(() => { const i = document.querySelector('input[aria-label="Buscar comando"]'); i && i.focus(); })()`);
await sleep(300);
await shot("palette-light");
await evaluate(`localStorage.setItem("fis:theme","dark")`);
await go(`${BASE}/dashboard`);
await evaluate(`document.documentElement.setAttribute("data-theme","dark")`);
await shot("home-dark");
ws.close();
chrome.kill();
