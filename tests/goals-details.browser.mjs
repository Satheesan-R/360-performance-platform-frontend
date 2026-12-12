// Actual Next/React integration in installed Chrome/Edge, via its DevTools protocol.
// No production identity controls or browser automation dependency are added.
// Start `npm run dev` first. Override UI06_BASE_URL / UI06_BROWSER when needed.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const base = process.env.UI06_BASE_URL ?? "http://localhost:3000";
const browserCandidates = [process.env.UI06_BROWSER, "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].filter(Boolean);
let executable;
for (const candidate of browserCandidates) { try { await fs.access(candidate); executable = candidate; break; } catch {} }
assert.ok(executable, "Set UI06_BROWSER to an installed Chromium browser");
const profile = await fs.mkdtemp(path.join(os.tmpdir(), "ui06-browser-"));
const artifacts = path.resolve("build/ui06-browser");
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
async function waitField(name) { await until(() => evaluate(`!!document.querySelector('[name="${name}"]') && !document.querySelector('[name="${name}"]').disabled`), `enabled ${name}`); }
async function fill(name, value) {
  await evaluate(`(() => { const el = document.querySelector('[name="${name}"]'); if (!el) throw Error('Missing ${name}'); const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', {bubbles:true})); })()`);
}
async function choose(name, value) {
  await waitField(name);
  await until(() => evaluate(`Array.from(document.querySelector('[name="${name}"]').options).some(o => o.value === ${JSON.stringify(value)})`), `${name} choice ${value}`);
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
  await evaluate(`sessionStorage.setItem('performance_platform_token','ui06-browser-test'); sessionStorage.setItem('performance_platform_user',${JSON.stringify(JSON.stringify({ id, email: `${id}@example.test`, role }))}); window.dispatchEvent(new Event('performance-auth-change'));`);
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
async function startAssignment(scope, owner, unit = null) {
  await waitText("Define an accountable outcome");
  await fill("title", `UI06 browser ${scope}`);
  await choose("planId", "demo-plan");
  await choose("scope", scope);
  if (unit) await choose(scope === "department" ? "departmentId" : "teamId", unit);
  await choose("ownerId", owner);
  if (scope !== "organization") await waitField("parentId");
}
try {
  let port;
  await until(async () => { try { port = (await fs.readFile(path.join(profile, "DevToolsActivePort"), "utf8")).split(/\r?\n/)[0]; return !!port; } catch { return false; } }, "browser startup");
  const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.addEventListener("open", resolve, { once: true }); ws.addEventListener("error", reject, { once: true }); });
  let dialogAccept = false, dialogs = 0;
  ws.addEventListener("message", event => {
    const message = JSON.parse(event.data);
    if (message.id) {
      const item = pending.get(message.id); if (!item) return;
      clearTimeout(item.timer); pending.delete(message.id);
      if (message.error) item.reject(Error(message.error.message)); else item.resolve(message.result);
    } else if (message.method === "Runtime.exceptionThrown") errors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
    else if (message.method === "Network.requestWillBeSent") requests.push(message.params.request.url);
    else if (message.method === "Page.javascriptDialogOpening") { dialogs++; command("Page.handleJavaScriptDialog", { accept: dialogAccept }).catch(() => {}); }
  });
  const target = await command("Target.createTarget", { url: "about:blank" }, null);
  const attached = await command("Target.attachToTarget", { targetId: target.targetId, flatten: true }, null); session = attached.sessionId;
  await command("Page.enable"); await command("Runtime.enable"); await command("Network.enable");
  if (process.env.UI06_LEGACY_HISTORY === "1") await command("Page.addScriptToEvaluateOnNewDocument", { source: "Object.defineProperty(window,'navigation',{value:undefined,configurable:true});" });
  await command("Page.navigate", { url: `${base}/login` }); await waitText("Sign"); await authenticate("hr");
  await command("Page.navigate", { url: `${base}/hr/goals/objectives` }); await waitText("6 matching objectives");
  await viewport(1440);
  await click("+ Create Objective"); await startAssignment("individual", "emp_a"); await choose("parentId", "team");
  await fill("title", "UI06 browser objective"); await click("Create Objective"); await waitText("Objective created"); await click("View Goal Details");
  await waitText("No Key Results available for this Goal.");
  const detailPath = await evaluate("location.pathname");
  assert.match(detailPath, /^\/hr\/goals\/objectives\/[^/]+$/);
  assert.match(await text(), /Approval: Not submitted/); assert.match(await text(), /Verified progress\s+Unavailable/);
  assert.equal(await evaluate("document.querySelector('a[href=\"/hr/goals/objectives\"]').getAttribute('aria-current')"), "page");
  assert.equal(await evaluate("getComputedStyle(document.querySelector('aside')).backgroundColor"), "rgb(255, 255, 255)");
  await screenshot("empty-draft-desktop");
  await click("+ Add Key Result"); await waitText("Add Key Result"); await checkLabels();
  assert.equal(await evaluate("document.querySelector('[name=evidenceRequired]').checked"), false);
  await fill("title", "Complete API delivery"); await fill("target", "0"); await fill("unit", "APIs"); await click("Save Key Result");
  await waitText("Increasing target must exceed baseline.");
  assert.equal(await evaluate("document.querySelector('[name=title]').value"), "Complete API delivery");
  await fill("target", "10");
  for (const width of [1600, 1440, 768, 390, 320]) await viewport(width);
  await screenshot("add-mobile"); await viewport(1440); await screenshot("add-desktop");
  await evaluate("(() => { const b=Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Save Key Result'); b.click(); b.click(); })()");
  await waitText("Key Result saved."); await waitText("Key Results (1)");
  assert.match(await text(), /Business version\s+2/); assert.match(await text(), /Actual: Unavailable · Accepted actual: Unavailable/);
  await click("Edit"); await waitText("Edit Key Result");
  assert.equal(await evaluate("document.querySelector('[name=target]').value"), "10");
  await fill("title", "Complete updated API delivery"); await fill("target", "12");
  await screenshot("edit-desktop"); await click("Save Key Result"); await waitText("Business version");
  assert.match(await text(), /Business version\s+3/); assert.match(await text(), /Complete updated API delivery/);
  await click("+ Add Key Result"); await fill("title", "Reduce API defects"); await fill("type", "decrease");
  await fill("baseline", "20"); await fill("target", "25"); await fill("unit", "defects");
  await evaluate("document.querySelector('[name=evidenceRequired]').click()"); await click("Save Key Result"); await waitText("Decreasing target must be below baseline.");
  await fill("target", "5"); await click("Save Key Result"); await waitText("Key Results (2)");
  assert.match(await text(), /Business version\s+4/); assert.match(await text(), /20 → 5 defects/); assert.match(await text(), /Evidence required/);
  await click("+ Add Key Result"); await fill("title", "Publish API documentation"); await fill("type", "milestone");
  assert.deepEqual(await evaluate("['baseline','target','unit'].map(n=>[document.querySelector('[name='+n+']').value,document.querySelector('[name='+n+']').readOnly])"), [["0", true], ["1", true], ["completion", true]]);
  await click("Save Key Result"); await waitText("Key Results (3)"); assert.match(await text(), /Business version\s+5/);
  for (const width of [1440, 768, 390, 320]) await viewport(width);
  await screenshot("details-mobile"); await viewport(1440); await screenshot("details-desktop");
  // Discard rejection protects Cancel, sidebar links, and browser Back in the real Next router.
  await click("+ Add Key Result"); await fill("title", "Unsaved definition");
  await command("Input.dispatchKeyEvent", { type: "keyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
  await command("Input.dispatchKeyEvent", { type: "keyUp", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
  assert.equal(await evaluate("document.activeElement !== document.body"), true, "Keyboard focus reaches the form");
  assert.equal(await evaluate("navigator.userActivation.hasBeenActive"), true, "History test includes real browser user interaction");
  let before = dialogs; await click("Cancel"); assert.equal(dialogs, before + 1);
  assert.equal(await evaluate("document.querySelector('[name=title]').value"), "Unsaved definition");
  before = dialogs; await navigate("/hr/goals/plans"); assert.equal(dialogs, before + 1); assert.equal(await evaluate("location.pathname"), detailPath);
  before = dialogs; await evaluate("history.back()"); await until(() => Promise.resolve(dialogs > before), "Back discard prompt");
  assert.equal(await evaluate("location.pathname"), detailPath); assert.equal(await evaluate("document.querySelector('[name=title]').value"), "Unsaved definition");
  dialogAccept = true; await click("Cancel"); await waitText("Key Results (3)"); dialogAccept = false;
  await click("← Objectives"); await waitText("7 matching objectives");
  // UI 04's enabled action opens the same detail route.
  await evaluate("(() => { const e=document.querySelector('input[type=search]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'UI06 browser objective'); e.dispatchEvent(new Event('input',{bubbles:true})); })()");
  await waitText("1 matching objective"); await click("View summary"); await click("View Goal Details"); await waitText("Key Results (3)");
  await click("← Objectives"); await waitText("7 matching objectives");
  await evaluate("(() => { const e=document.querySelector('input[type=search]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'Develop the authentication module'); e.dispatchEvent(new Event('input',{bubbles:true})); })()");
  await waitText("1 matching objective"); await click("View summary"); await click("View Goal Details"); await waitText("Key Results (2)");
  assert.match(await text(), /Reported progress\s+40%/); assert.match(await text(), /Verified progress\s+30%/);
  assert.equal(await evaluate("Array.from(document.querySelectorAll('main button')).filter(b=>b.textContent==='Edit'||b.textContent==='+ Add Key Result').every(b=>b.disabled)"), true);
  await screenshot("active-read-only-desktop");
  await viewport(320); await screenshot("active-read-only-mobile"); await viewport(1440);
  // In-app identity changes reset detail state and prevent old draft access.
  await click("← Objectives"); await waitText("7 matching objectives"); await click("+ Create Objective"); await startAssignment("individual", "emp_a");
  await fill("title", "Identity reset draft"); await choose("parentId", "team"); await click("Create Objective"); await waitText("Objective created"); await click("View Goal Details");
  await waitText("No Key Results available"); await click("+ Add Key Result"); await fill("title", "Secret draft input");
  await authenticate("hr", "hr-b"); await waitText("Goal unavailable."); assert.doesNotMatch(await text(), /Secret draft input|Identity reset draft/);
  await click("← Objectives"); await waitText("6 matching objectives");
  await command("Page.navigate", { url: `${base}/hr/goals/objectives/missing` }); await waitText("Goal unavailable."); await click("Retry loading Goal"); await waitText("Goal unavailable.");
  // Employee proposal has its own authorized detail route, including hidden parent handling.
  await authenticate("employee"); await command("Page.navigate", { url: `${base}/employee/goals/propose` }); await waitText("Propose Individual Objective");
  await fill("title", "UI06 employee objective"); await choose("planId", "demo-plan"); await choose("parentId", "team");
  await click("Save proposal as draft"); await waitText("Objective created"); await click("View Goal Details"); await waitText("No Key Results available");
  assert.match(await evaluate("location.pathname"), /^\/employee\/goals\/objectives\/[^/]+$/);
  assert.match(await text(), /Alignment unavailable/); assert.doesNotMatch(await text(), /Build reliable backend services/);
  await click("+ Add Key Result"); await fill("title", "Employee milestone"); await fill("type", "milestone"); await click("Save Key Result"); await waitText("Key Results (1)");
  await screenshot("employee-details-desktop");
  await click("+ Add Key Result"); await fill("title", "Discard through browser Back");
  dialogAccept = true; await evaluate("history.back()");
  await until(() => evaluate("location.pathname === '/employee/goals/propose'"), "confirmed Back leaves the editor");
  await waitText("Propose Individual Objective"); dialogAccept = false;
  await command("Page.navigate", { url: `${base}/hr/goals/objectives/individual` }); await waitText("Employee Dashboard");
  await evaluate("sessionStorage.removeItem('performance_platform_token'); sessionStorage.removeItem('performance_platform_user'); window.dispatchEvent(new Event('performance-auth-change'));");
  await until(() => evaluate("location.pathname === '/login'"), "logout redirect");
  assert.deepEqual(errors, [], "No unhandled browser exceptions");
  assert.deepEqual(requests.filter(url => /\/api\/(?:goals|goal-plans|employees|teams|departments)(?:[/?]|$)/.test(url)), [], "No live Goal or organization API requests");
  console.log("PASS: UI 05 → UI 06, UI 04 → UI 06, add/edit/increase/decrease/milestone, evidence policy, version increments, duplicate clicks, active locks, hidden parents, missing/retry, cancel/sidebar/browser Back discard protection, identity isolation, employee routes, responsive 1600/1440/768/390/320, zero live API requests and browser exceptions.");
  console.log(`Screenshots: ${artifacts}`);
} catch (error) {
  try { await screenshot("failure"); console.error((await text()).slice(0, 6500)); } catch {}
  throw error;
} finally {
  if (ws?.readyState === WebSocket.OPEN) { try { await command("Browser.close", {}, null); } catch {} ws.close(); }
  browser.kill();
  for (const item of pending.values()) { clearTimeout(item.timer); item.reject(Error("Browser closed")); }
  await delay(250);
  if (path.dirname(path.resolve(profile)) === path.resolve(os.tmpdir()) && path.basename(profile).startsWith("ui06-browser-")) {
    await fs.rm(profile, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
  }
}
