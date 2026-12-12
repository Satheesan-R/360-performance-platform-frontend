// Actual Next/React integration in installed Chrome/Edge, via its DevTools protocol.
// No production identity controls or browser automation dependency are added.
// Start `npm run dev` first. Override UI07_BASE_URL / UI07_BROWSER when needed.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const base = process.env.UI07_BASE_URL ?? "http://localhost:3000";
const browserCandidates = [process.env.UI07_BROWSER, "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].filter(Boolean);
let executable;
for (const candidate of browserCandidates) { try { await fs.access(candidate); executable = candidate; break; } catch {} }
assert.ok(executable, "Set UI07_BROWSER to an installed Chromium browser");
const profile = await fs.mkdtemp(path.join(os.tmpdir(), "ui07-browser-"));
const artifacts = path.resolve("build/ui07-browser");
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
  await evaluate(`sessionStorage.setItem('performance_platform_token','ui07-browser-test'); sessionStorage.setItem('performance_platform_user',${JSON.stringify(JSON.stringify({ id, email: `${id}@example.test`, role }))}); window.dispatchEvent(new Event('performance-auth-change'));`);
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
  await fill("title", `UI07 browser ${scope}`);
  await choose("planId", "demo-plan");
  await choose("scope", scope);
  if (unit) await choose(scope === "department" ? "departmentId" : "teamId", unit);
  await choose("ownerId", owner);
  if (scope !== "organization") await waitField("parentId");
}
const visibleGoals = () => evaluate("Array.from(document.querySelectorAll('article[data-goal-id]')).filter(el=>el.getClientRects().length>0).length");
const scopeCounts = () => evaluate("document.querySelector('[aria-label=\"Selected Plan scope counts\"]').innerText");
async function viewGoal(id) {
  await evaluate(`document.querySelector('article[data-goal-id="${id}"] button[aria-label^="View Objective:"]').click()`);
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
  });
  const target = await command("Target.createTarget", { url: "about:blank" }, null);
  const attached = await command("Target.attachToTarget", { targetId: target.targetId, flatten: true }, null); session = attached.sessionId;
  await command("Page.enable"); await command("Runtime.enable"); await command("Network.enable");
  await command("Page.navigate", { url: `${base}/login` }); await waitText("Sign"); await authenticate("hr");
  await command("Page.navigate", { url: `${base}/hr/goals/alignment` }); await waitText("6 matching"); await viewport(1440); await checkLabels();
  assert.equal(await visibleGoals(), 6);
  assert.equal(await evaluate("document.querySelector('a[href=\"/hr/goals/alignment\"]').getAttribute('aria-current')"), "page");
  assert.equal(await evaluate("getComputedStyle(document.querySelector('aside')).backgroundColor"), "rgb(255, 255, 255)");
  const initialCounts = await scopeCounts();
  assert.match(initialCounts, /Organization\s+1/); assert.match(initialCounts, /Department\s+1/); assert.match(initialCounts, /Team\s+1/); assert.match(initialCounts, /Individual\s+3/);
  assert.equal(await evaluate("document.querySelector('[data-goal-id=individual]').closest('li').parentElement.closest('li').querySelector(':scope>article').dataset.goalId"), "team");
  assert.equal(await evaluate("document.querySelector('[data-goal-id=training]').closest('li').parentElement.closest('li').querySelector(':scope>article').dataset.goalId"), "org");
  assert.match(await text(), /Aggregation unavailable/); assert.match(await text(), /40%/); assert.match(await text(), /30%/);
  await screenshot("full-desktop");
  await click("Collapse all"); assert.equal(await visibleGoals(), 1);
  await click("Expand all"); assert.equal(await visibleGoals(), 6);
  // Enter operates the accessible branch button and focus remains visible.
  await evaluate("document.querySelector('button[aria-label=\"Collapse Deliver a secure banking application\"]').focus()");
  await command("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r", unmodifiedText: "\r" });
  await command("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  assert.equal(await visibleGoals(), 1);
  await fill("search", "authentication"); await waitText("1 matching · 4 in filtered tree"); assert.equal(await visibleGoals(), 4);
  assert.equal(await scopeCounts(), initialCounts);
  assert.equal(await evaluate("Array.from(document.querySelectorAll('article[data-goal-id]')).filter(el=>el.textContent.includes('Context only')).length"), 3);
  assert.equal(await evaluate("Array.from(document.querySelectorAll('main button')).filter(el=>['Expand all','Collapse all'].includes(el.textContent)).every(el=>el.disabled)"), true);
  assert.equal(await evaluate("Array.from(document.querySelectorAll('button[aria-expanded]')).filter(el=>el.closest('main')).every(el=>el.disabled && el.getAttribute('aria-expanded')==='true')"), true);
  await screenshot("filtered-desktop");
  await fill("scope", "team"); await waitText("No matching authorized Goals."); assert.equal(await scopeCounts(), initialCounts);
  await fill("scope", "individual"); await fill("status", "completed"); await waitText("No matching authorized Goals.");
  await click("Clear filters"); await waitText("6 matching"); await fill("search", "Employee A"); await waitText("3 matching");
  await fill("status", "completed"); await waitText("1 matching · 2 in filtered tree");
  await click("Clear filters"); await click("Expand all"); await waitText("6 matching");
  await fill("search", "authentication"); await choose("planId", "demo-2"); await waitText("No authorized Goals in this Plan.");
  assert.equal(await evaluate("document.querySelector('[name=search]').value"), "");
  assert.equal(await evaluate("document.querySelector('[name=scope]').value"), "all");
  await choose("planId", "demo-3"); await waitText("No authorized Goals in this Plan.");
  await choose("planId", "demo-5"); await waitText("No authorized Goals in this Plan.");
  await choose("planId", "demo-plan"); await waitText("6 matching"); assert.equal(await visibleGoals(), 6);
  await viewGoal("individual"); await waitText("Key Results (2)"); assert.match(await text(), /Business version\s+4/);
  assert.equal(await evaluate("Array.from(document.querySelectorAll('main button')).find(el=>el.textContent==='+ Add Key Result').disabled"), true);
  await navigate("/hr/goals/alignment"); await waitText("6 matching");
  // New UI 05 records appear dynamically, including multiple roots and standalone branches.
  await navigate("/hr/goals/objectives"); await waitText("6 matching objectives"); await click("+ Create Objective");
  await startAssignment("individual", "emp_a"); await fill("title", "UI07 standalone priority"); await fill("standaloneReason", "A justified independent outcome");
  await click("Create Objective"); await waitText("Objective created"); await click("View Goal Details"); await waitText("No Key Results available");
  await navigate("/hr/goals/alignment"); await waitText("7 matching"); assert.match(await text(), /Standalone/); assert.equal(await evaluate("document.querySelector('ul[aria-label=\"Goal alignment tree\"]').children.length"), 2);
  assert.match(await text(), /Unavailable/);
  await navigate("/hr/goals/objectives"); await waitText("7 matching objectives"); await click("+ Create Objective");
  await startAssignment("organization", "emp_hr"); await fill("title", "UI07 second organization root"); await click("Create Objective"); await waitText("Objective created");
  await click("View Goal Details"); await waitText("No Key Results available"); await navigate("/hr/goals/alignment"); await waitText("8 matching");
  assert.equal(await evaluate("document.querySelector('ul[aria-label=\"Goal alignment tree\"]').children.length"), 3);
  for (const width of [1600, 1440, 768, 390, 320]) await viewport(width);
  await screenshot("full-mobile"); await viewport(1440); await screenshot("multiple-roots-desktop");
  await fill("search", "authentication"); await viewport(320); await screenshot("filtered-mobile"); await viewport(1440); await click("Clear filters");
  // A UI 03 Plan is selectable immediately, with no invented Objectives.
  await navigate("/hr/goals/plans"); await waitText("Goal Plans"); await click("+ Create Goal Plan"); await waitText("Plan information");
  await fill("title", "UI07 shared empty plan"); await fill("startDate", "2027-01-01"); await fill("endDate", "2027-06-30");
  await click("Create Goal Plan"); await waitText("Goal Plan created"); await click("Back to Goal Plans"); await waitText("UI07 shared empty plan");
  await navigate("/hr/goals/alignment"); await waitText("8 matching");
  const newPlan = await evaluate("Array.from(document.querySelector('[name=planId]').options).find(el=>el.textContent.startsWith('UI07 shared empty plan')).value");
  await choose("planId", newPlan); await waitText("No authorized Goals in this Plan."); await screenshot("empty-plan-desktop");
  await fill("search", "private user filter"); await authenticate("hr", "hr-b"); await waitText("6 matching");
  assert.equal(await evaluate("document.querySelector('[name=planId]').value"), "demo-plan"); assert.equal(await evaluate("document.querySelector('[name=search]').value"), "");
  assert.equal(await evaluate("Array.from(document.querySelector('[name=planId]').options).some(el=>el.textContent.includes('UI07 shared empty plan'))"), false);
  assert.doesNotMatch(await text(), /UI07 standalone priority|UI07 second organization root/); assert.equal(await visibleGoals(), 6);
  await authenticate("employee"); await until(() => evaluate("location.pathname === '/employee/dashboard'"), "employee guard redirects");
  await command("Page.navigate", { url: `${base}/hr/goals/alignment` }); await waitText("Employee Dashboard");
  await evaluate("sessionStorage.removeItem('performance_platform_token'); sessionStorage.removeItem('performance_platform_user'); window.dispatchEvent(new Event('performance-auth-change'));");
  await until(() => evaluate("location.pathname === '/login'"), "logout redirect");
  await command("Page.navigate", { url: `${base}/hr/goals/alignment` }); await until(() => evaluate("location.pathname === '/login'"), "unauthenticated direct URL redirects");
  assert.deepEqual(errors, [], "No unhandled browser exceptions");
  assert.deepEqual(requests.filter(url => /\/api\/(?:goals|goal-plans|employees|teams|departments)(?:[/?]|$)/.test(url)), [], "No live Goal or organization API requests");
  console.log("PASS: shared six-Goal tree, actual/skipped parent links, stable scope counts, combined search/scope/lifecycle filters, context-only ancestors, keyboard expansion, expand/collapse all, UI 06 navigation, dynamic UI 05 standalone/multiple roots, UI 03 empty Plans, Plan/identity resets, role guards, responsive 1600/1440/768/390/320, zero live API requests and unhandled exceptions.");
  console.log(`Screenshots: ${artifacts}`);
} catch (error) {
  try { await screenshot("failure"); console.error((await text()).slice(0, 6500)); } catch {}
  throw error;
} finally {
  if (ws?.readyState === WebSocket.OPEN) { try { await command("Browser.close", {}, null); } catch {} ws.close(); }
  browser.kill();
  for (const item of pending.values()) { clearTimeout(item.timer); item.reject(Error("Browser closed")); }
  await delay(250);
  if (path.dirname(path.resolve(profile)) === path.resolve(os.tmpdir()) && path.basename(profile).startsWith("ui07-browser-")) {
    await fs.rm(profile, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
  }
}
