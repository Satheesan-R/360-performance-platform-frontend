// Actual Next/React integration in installed Chrome/Edge, via its DevTools protocol.
// No production identity controls or browser automation dependency are added.
// Start `npm run dev` first. Override UI08_BASE_URL / UI08_BROWSER when needed.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const base = process.env.UI08_BASE_URL ?? "http://localhost:3000";
const browserCandidates = [process.env.UI08_BROWSER, "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].filter(Boolean);
let executable;
for (const candidate of browserCandidates) { try { await fs.access(candidate); executable = candidate; break; } catch {} }
assert.ok(executable, "Set UI08_BROWSER to an installed Chromium browser");
const profile = await fs.mkdtemp(path.join(os.tmpdir(), "ui08-browser-"));
const artifacts = path.resolve("build/ui08-browser");
await fs.mkdir(artifacts, { recursive: true });
const browser = spawn(executable, ["--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"], { windowsHide: true, stdio: "ignore" });
const errors = [], requests = [], pending = new Map();
let ws, sequence = 0, session;
async function until(callback, label, timeout = 30000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) { if (await callback()) return; await delay(80); }
  throw new Error(`Timed out: ${label}`);
}
function command(method, params = {}, sid = session) {
  return new Promise((resolve, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => { pending.delete(id); reject(Error(`CDP timeout: ${method}`)); }, 30000);
    pending.set(id, { resolve, reject, timer });
    ws.send(JSON.stringify({ id, method, params, ...(sid ? { sessionId: sid } : {}) }));
  });
}
async function evaluate(expression) {
  const result = await command("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
  return result.result.value;
}
const text = () => evaluate("document.body?.innerText ?? ''");
async function waitText(value) { await until(async () => (await text()).includes(value), value); }
async function waitField(name) { await until(() => evaluate(`!!document.querySelector('main [name="${name}"]') && !document.querySelector('main [name="${name}"]').disabled`), `enabled ${name}`); }
async function fill(name, value) {
  await evaluate(`(() => { const el = document.querySelector('main [name="${name}"]'); if (!el) throw Error('Missing ${name}'); const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', {bubbles:true})); })()`);
}
async function choose(name, value) {
  await waitField(name);
  await until(() => evaluate(`Array.from(document.querySelector('main [name="${name}"]').options).some(o => o.value === ${JSON.stringify(value)})`), `${name} choice ${value}`);
  await fill(name, value);
}
async function click(label) {
  await until(() => evaluate(`Array.from(document.querySelectorAll('button,a')).some(el => el.textContent.trim() === ${JSON.stringify(label)} && !el.disabled)`), `click ${label}`);
  await evaluate(`Array.from(document.querySelectorAll('button,a')).find(el => el.textContent.trim() === ${JSON.stringify(label)} && !el.disabled).click()`);
}
async function navigate(route) {
  // Use a client Link so the shared browser-memory store survives route changes.
  await evaluate(`(() => { const a = Array.from(document.querySelectorAll('a')).find(a => new URL(a.href).pathname === ${JSON.stringify(route)}); if (!a) throw Error('No Link for ${route}'); a.click(); })()`);
}
async function authenticate(role, id = `${role}-a`) {
  await evaluate(`sessionStorage.setItem('performance_platform_token','ui08-browser-test'); sessionStorage.setItem('performance_platform_user',${JSON.stringify(JSON.stringify({ id, email: `${id}@example.test`, role }))}); window.dispatchEvent(new Event('performance-auth-change'));`);
}
async function viewport(width) {
  await command("Emulation.setDeviceMetricsOverride", { width, height: 1000, deviceScaleFactor: 1, mobile: false });
  await delay(120);
  assert.equal(await evaluate("document.documentElement.scrollWidth <= window.innerWidth"), true, `document overflow at ${width}px`);
}
async function screenshot(name) {
  const result = await command("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
  await fs.writeFile(path.join(artifacts, `${name}.png`), Buffer.from(result.data, "base64"));
}
async function checkLabels() {
  const missing = await evaluate(`Array.from(document.querySelectorAll('main input,main textarea,main select')).filter(el => !el.id || !document.querySelector('label[for="'+CSS.escape(el.id)+'"]')).map(el=>el.name)`);
  assert.deepEqual(missing, [], "All form fields have associated labels");
}
try {
  let port;
  await until(async () => { try { port = (await fs.readFile(path.join(profile, "DevToolsActivePort"), "utf8")).split(/\r?\n/)[0]; return !!port; } catch { return false; } }, "browser startup");
  const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.addEventListener("open", resolve, { once: true }); ws.addEventListener("error", reject, { once: true }); });
  ws.addEventListener("message", event => {
    const message = JSON.parse(event.data);
    if (message.id) {
      const item = pending.get(message.id); if (!item) return;
      clearTimeout(item.timer); pending.delete(message.id);
      if (message.error) item.reject(Error(message.error.message)); else item.resolve(message.result);
    } else if (message.method === "Runtime.exceptionThrown") errors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
    else if (message.method === "Network.requestWillBeSent") requests.push(message.params.request.url);
    else if (message.method === "Page.javascriptDialogOpening") command("Page.handleJavaScriptDialog", { accept: false }).catch(() => {});
  });
  const target = await command("Target.createTarget", { url: "about:blank" }, null);
  const attached = await command("Target.attachToTarget", { targetId: target.targetId, flatten: true }, null); session = attached.sessionId;
  await command("Page.enable"); await command("Runtime.enable"); await command("Network.enable");
  await command("Page.navigate", { url: `${base}/login` }); await waitText("Sign"); await authenticate("employee");
  await command("Page.navigate", { url: `${base}/employee/goals` }); await waitText("No personally owned Goals yet.");
  await viewport(1440); await checkLabels();
  assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('[aria-label=\"Personal Goal summary\"] strong')).map(e=>e.textContent)"), ["0", "0", "0", "0"]);
  // No invented login-to-Employee mapping: start with an empty personal workspace.
  assert.doesNotMatch(await text(), /Develop the authentication module|Complete security awareness/);
  await choose("planId", "demo-3"); await waitText("0 matching Goals"); await click("+ Propose Goal");
  await waitText("Propose Individual Objective"); await waitField("planId"); await checkLabels();
  assert.equal(await evaluate("document.querySelector('main [name=planId]').value"), "", "proposal starts with a blank Plan");
  assert.deepEqual(await evaluate("[document.querySelector('main [name=scope]').value,document.querySelector('main [name=scope]').disabled]"), ["individual", true]);
  assert.equal(await evaluate("!!document.querySelector('main [name=ownerId]')"), false);
  assert.match(await text(), /Ownership is locked to your authenticated Employee/);
  assert.equal(await evaluate("Array.from(document.querySelectorAll('main input')).some(e=>e.readOnly&&e.value==='employee-a@example.test')"), true);
  await fill("title", "UI08 personal API delivery"); await fill("description", "A personal draft shared with Goal Details.");
  await choose("planId", "demo-plan"); await choose("parentId", "team");
  await screenshot("proposal-desktop"); await viewport(320); await screenshot("proposal-mobile"); await viewport(1440);
  await evaluate("(() => { const b=Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Save proposal as draft'); b.click(); b.click(); })()");
  await waitText("Objective created"); await click("Back to My Goals"); await waitText("1 matching Goals");
  assert.equal(await evaluate("location.pathname"), "/employee/goals");
  assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('[aria-label=\"Personal Goal summary\"] strong')).map(e=>e.textContent)"), ["1", "0", "0", "0"]);
  await click("Show Key Results (0)"); await waitText("No Key Results defined.");
  await click("View Goal Details →"); await waitText("No Key Results available for this Goal.");
  const detailPath = await evaluate("location.pathname");
  assert.equal(await evaluate("new URLSearchParams(location.search).get('from')"), "my-goals");
  await click("+ Add Key Result"); await fill("title", "Deliver personal APIs"); await fill("target", "10"); await fill("unit", "APIs");
  await evaluate("document.querySelector('main [name=evidenceRequired]').click()"); await click("Save Key Result"); await waitText("Key Results (1)");
  await click("+ Add Key Result"); await fill("title", "Publish personal documentation"); await fill("type", "milestone"); await click("Save Key Result"); await waitText("Key Results (2)");
  assert.match(await text(), /Business version\s+3/);
  await click("← Objectives"); await waitText("1 matching Goals");
  assert.equal(await evaluate("location.pathname"), "/employee/goals");
  await screenshot("my-goals-desktop"); await click("Show Key Results (2)"); await waitText("Reported actual: Unavailable");
  assert.match(await text(), /Evidence required/); assert.match(await text(), /Evidence optional/);
  assert.match(await text(), /Target: 1 completion/); assert.match(await text(), /Parent unavailable/);
  assert.doesNotMatch(await text(), /Build reliable backend services/);
  assert.equal(await evaluate("getComputedStyle(document.querySelector('[role=progressbar] > div')).backgroundColor"), "rgb(49, 90, 203)");
  assert.equal(await evaluate("Array.from(document.querySelectorAll('main strong')).some(e=>e.textContent==='Unavailable'&&getComputedStyle(e.parentElement).color==='rgb(8, 124, 115)')"), true);
  assert.equal(await evaluate("document.querySelector('button[aria-expanded=true]').getAttribute('aria-controls')===document.querySelector('section[aria-label=\"Key Results: UI08 personal API delivery\"]').id"), true);
  await screenshot("expanded-key-results-desktop");
  // Real keyboard activation toggles the accessible KR summary.
  await evaluate("document.querySelector('button[aria-expanded=true]').focus()");
  assert.equal(await evaluate("document.activeElement===document.querySelector('button[aria-expanded=true]')"), true);
  await command("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", text: "\r", windowsVirtualKeyCode: 13 });
  await command("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  await until(() => evaluate("document.querySelector('button[aria-expanded]').getAttribute('aria-expanded')==='false'"), "keyboard collapses KRs");
  await click("Show Key Results (2)");
  for (const width of [1600, 1440, 768, 390, 320]) await viewport(width);
  await screenshot("expanded-key-results-mobile"); await viewport(1440);
  await fill("search", "employee-a"); await waitText("No matching personal Goals.");
  assert.equal(await evaluate("document.querySelector('[aria-label=\"Personal Goal summary\"] strong').textContent"), "1");
  await click("Clear filters"); await waitText("1 matching Goals");
  assert.equal(await evaluate("document.querySelector('button[aria-expanded]').getAttribute('aria-expanded')"), "false");
  await fill("search", "API delivery"); await waitText("1 matching Goals");
  await choose("status", "active"); await waitText("No matching personal Goals.");
  await choose("status", "draft"); await waitText("1 matching Goals");
  await choose("planId", "demo-2"); await waitText("No matching personal Goals."); await click("Clear filters"); await waitText("1 matching Goals");
  // Seven personal Goals use the existing form and one shared store, six cards per page.
  for (let index = 1; index <= 6; index++) {
    await click("+ Propose Goal"); await waitText("Propose Individual Objective"); await waitField("planId");
    await fill("title", `UI08 personal pagination ${index}`); await choose("planId", "demo-plan");
    await waitField("parentId"); await fill("standaloneReason", "Individual development outcome with no broader Goal.");
    await click("Save proposal as draft"); await waitText("Objective created"); await click("Back to My Goals"); await waitText(`${index + 1} matching Goals`);
  }
  assert.equal(await evaluate("document.querySelectorAll('[data-personal-goal]').length"), 6);
  await click("Next"); await waitText("Page 2 of 2");
  assert.equal(await evaluate("document.querySelectorAll('[data-personal-goal]').length"), 1);
  assert.equal(await evaluate("document.querySelector('[aria-label=\"Personal Goal summary\"] strong').textContent"), "7");
  await click("Previous"); await waitText("Page 1 of 2");
  // Existing Dashboard entry is a client Link, retaining the browser-memory prototype.
  await navigate("/employee/dashboard"); await waitText("Employee Dashboard");
  await evaluate("document.querySelector('a[href=\"/employee/goals\"]').click()"); await waitText("7 matching Goals");
  // Changing authenticated identity removes the prior personal rows and capabilities.
  await fill("search", "pagination"); await waitText("6 matching Goals"); await authenticate("employee", "employee-b");
  await waitText("No personally owned Goals yet."); assert.equal(await evaluate("document.querySelector('main [name=search]').value"), "");
  assert.doesNotMatch(await text(), /UI08 personal/);
  await command("Page.navigate", { url: `${base}${detailPath}?from=my-goals` }); await waitText("Goal unavailable.");
  await click("← Objectives"); await waitText("No personally owned Goals yet.");
  // Personal access does not widen the global Employee or HR guards.
  for (const role of ["department_manager", "tech_lead", "hr"]) {
    await authenticate(role); await command("Page.navigate", { url: `${base}/employee/goals` }); await waitText("No personally owned Goals yet.");
    assert.equal(await evaluate("Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='+ Propose Goal')"), false);
    assert.equal(await evaluate("getComputedStyle(document.querySelector('aside')).backgroundColor"), "rgb(255, 255, 255)");
    if (role === "hr") assert.equal(await evaluate("document.querySelectorAll('a[href=\"/employee/goals\"]').length"), 1);
  }
  await authenticate("department_manager"); await command("Page.navigate", { url: `${base}/employee/profile` });
  await until(() => evaluate("location.pathname==='/manager/dashboard'"), "other Employee pages keep their guard");
  await authenticate("employee"); await command("Page.navigate", { url: `${base}/hr/goals` }); await waitText("Employee Dashboard");
  await evaluate("sessionStorage.removeItem('performance_platform_token'); sessionStorage.removeItem('performance_platform_user'); window.dispatchEvent(new Event('performance-auth-change'));");
  await until(() => evaluate("location.pathname==='/login'"), "logout redirect");
  assert.deepEqual(errors, [], "No unhandled browser exceptions");
  assert.deepEqual(requests.filter(url => /\/api\/(?:goals|goal-plans|employees|teams|departments)(?:[/?]|$)/.test(url)), [], "No live Goal or organization API requests");
  console.log("PASS: existing My Goals route, locked UI 05 self-proposal, duplicate prevention, refreshed shared Goals, UI 06 KR definitions/version/progress/evidence, accessible keyboard expansion, literal title/Plan/lifecycle filters, six-card pagination, Dashboard memory retention, personal role boundaries, identity isolation, responsive 1600/1440/768/390/320, zero live API requests and browser exceptions.");
  console.log(`Screenshots: ${artifacts}`);
} catch (error) {
  try { await screenshot("failure"); console.error((await text()).slice(0, 6500)); } catch {}
  throw error;
} finally {
  if (ws?.readyState === WebSocket.OPEN) { try { await command("Browser.close", {}, null); } catch {} ws.close(); }
  browser.kill();
  for (const item of pending.values()) { clearTimeout(item.timer); item.reject(Error("Browser closed")); }
  await delay(250);
  if (path.dirname(path.resolve(profile)) === path.resolve(os.tmpdir()) && path.basename(profile).startsWith("ui08-browser-")) {
    await fs.rm(profile, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
  }
}
