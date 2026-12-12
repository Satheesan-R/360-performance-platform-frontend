// Actual Next/React integration in installed Chrome/Edge, via its DevTools protocol.
// No production identity controls or browser automation dependency are added.
// Start `npm run dev` first. Override UI05_BASE_URL / UI05_BROWSER when needed.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const base = process.env.UI05_BASE_URL ?? "http://localhost:3000";
const browserCandidates = [process.env.UI05_BROWSER, "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].filter(Boolean);
let executable;
for (const candidate of browserCandidates) { try { await fs.access(candidate); executable = candidate; break; } catch {} }
assert.ok(executable, "Set UI05_BROWSER to an installed Chromium browser");
const profile = await fs.mkdtemp(path.join(os.tmpdir(), "ui05-browser-"));
const artifacts = path.resolve("build/ui05-browser");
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
  await evaluate(`sessionStorage.setItem('performance_platform_token','ui05-browser-test'); sessionStorage.setItem('performance_platform_user',${JSON.stringify(JSON.stringify({ id, email: `${id}@example.test`, role }))}); window.dispatchEvent(new Event('performance-auth-change'));`);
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
  await fill("title", `UI05 browser ${scope}`);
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
  console.log("Browser connected; starting React integration checks.");
  await command("Page.enable"); await command("Runtime.enable"); await command("Network.enable");
  await command("Page.navigate", { url: `${base}/login` }); await waitText("Sign");
  await authenticate("hr");
  await command("Page.navigate", { url: `${base}/hr/goals/objectives` }); await waitText("6 matching objectives");
  await viewport(1440);
  await click("+ Create Objective"); await startAssignment("department", "emp_manager", "dep_eng");
  await choose("parentId", "org"); await checkLabels();
  assert.match(await text(), /Alignment does not automatically contribute/);
  assert.equal(await evaluate("getComputedStyle(document.querySelector('aside')).backgroundColor"), "rgb(255, 255, 255)");
  await screenshot("assignment-desktop");
  for (const width of [1600, 1440, 768, 390, 320]) await viewport(width);
  await screenshot("assignment-mobile"); await viewport(1440);
  // Upstream changes immediately clear unit/owner/alignment, then refetch eligibility.
  await choose("scope", "team");
  assert.equal(await evaluate("document.querySelector('[name=ownerId]').value"), "");
  await choose("teamId", "team_backend"); await choose("ownerId", "emp_lead"); await waitField("parentId");
  const teamParents = await evaluate("Array.from(document.querySelector('[name=parentId]').options).map(o=>o.value)");
  assert.ok(teamParents.includes("org") && teamParents.includes("dept") && !teamParents.includes("team"));
  await choose("parentId", "org");
  await choose("ownerId", "emp_a"); await waitField("parentId");
  assert.equal(await evaluate("document.querySelector('[name=parentId]').value"), "");
  await choose("planId", "demo-2"); await waitField("scope");
  assert.equal(await evaluate("document.querySelector('[name=scope]').value"), "");
  await choose("planId", "demo-plan"); await choose("scope", "department"); await choose("departmentId", "dep_eng"); await choose("ownerId", "emp_manager"); await choose("parentId", "org");
  await click("Create Objective"); await waitText("Objective created"); await click("View Goal Details"); await waitText("No Key Results available"); await click("← Objectives"); await waitText("Objective list");
  await evaluate("(() => { const el=document.querySelector('input[type=search]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'UI05 browser department'); el.dispatchEvent(new Event('input',{bubbles:true})); })()");
  await waitText("1 matching objective"); assert.match(await text(), /UI05 browser department/); assert.match(await text(), /Not submitted/); assert.match(await text(), /Unavailable/);
  await click("Clear filters"); await waitText("7 matching objectives");
  const beforeSearchCount = await evaluate("document.querySelector('section[aria-label=\"Objective summary counts\"]').innerText");
  const searchSelector = await evaluate("document.querySelector('input[type=search]').id");
  await evaluate(`(() => { const el=document.getElementById(${JSON.stringify(searchSelector)}); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'UI05 browser'); el.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  await waitText("1 matching objective"); assert.equal(await evaluate("document.querySelector('section[aria-label=\"Objective summary counts\"]').innerText"), beforeSearchCount);
  await click("Clear filters"); await waitText("7 matching objectives");
  await evaluate(`(() => { const el=Array.from(document.querySelectorAll('select')).find(el=>el.id.endsWith('-scope')); el.value='individual'; el.dispatchEvent(new Event('change',{bubbles:true})); })()`);
  await waitText("3 matching objectives"); assert.equal(await evaluate("document.querySelector('section[aria-label=\"Objective summary counts\"]').innerText"), beforeSearchCount);
  await click("Clear filters"); await waitText("7 matching objectives");
  await click("Next"); await waitText("Page 2 of 2"); await click("Previous"); await waitText("Page 1 of 2");
  await evaluate("Array.from(document.querySelectorAll('button')).find(el=>el.textContent==='View summary').focus()");
  await command("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r", unmodifiedText: "\r" });
  await command("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  await waitText("Objective summary"); assert.match(await text(), /View Goal Details/);
  await navigate("/hr/goals/plans"); await waitText("Goal Plans"); await waitText("Banking Application Delivery");
  await until(() => evaluate("Array.from(document.querySelectorAll('article')).some(card=>card.textContent.includes('Banking Application Delivery') && card.textContent.includes('7 visible objectives'))"), "UI 02 count updates");
  await navigate("/hr/goals/overview"); await waitText("Goal & OKR Overview"); await waitText("7");
  assert.match(await text(), /UI05 browser department/);
  // Regression: UI 03 draft Plan creation and subsequent UI 05 eligibility.
  await navigate("/hr/goals/plans"); await waitText("Goal Plans"); await click("+ Create Goal Plan"); await waitText("Plan information");
  await fill("title", "UI05 regression plan"); await fill("startDate", "2027-01-01"); await fill("endDate", "2027-06-30");
  await click("Create Goal Plan"); await waitText("Goal Plan created"); await click("Back to Goal Plans"); await waitText("UI05 regression plan");
  await navigate("/hr/goals/objectives"); await waitText("Objective list"); await click("+ Create Objective"); await waitField("planId");
  assert.equal(await evaluate("Array.from(document.querySelector('[name=planId]').options).some(o=>o.textContent==='UI05 regression plan')"), true);
  // Organization roots and standalone lower scopes.
  await startAssignment("organization", "emp_hr"); assert.equal(await evaluate("!!document.querySelector('[name=parentId]')"), false);
  await choose("scope", "individual"); await choose("ownerId", "emp_a"); await waitField("parentId");
  await fill("standaloneReason", "Independent objective justified in browser test"); await checkLabels();
  // Keyboard focus remains visible and cancel honours the discard prompt.
  await command("Input.dispatchKeyEvent", { type: "keyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
  await command("Input.dispatchKeyEvent", { type: "keyUp", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
  assert.ok(await evaluate("document.activeElement !== document.body"));
  // Identity change remounts the form and clears session-created Goals and Plans.
  await authenticate("hr", "hr-b"); await waitText("Define an accountable outcome");
  await until(() => evaluate("document.querySelector('[name=title]')?.value === ''"), "identity clears input");
  await waitField("planId"); assert.equal(await evaluate("Array.from(document.querySelector('[name=planId]').options).some(o=>o.textContent==='UI05 regression plan')"), false);
  await fill("title", "Discard test");
  let dialogHandled;
  const dialogListener = async event => {
    const message = JSON.parse(event.data); if (message.method !== "Page.javascriptDialogOpening") return;
    await command("Page.handleJavaScriptDialog", { accept: false }); dialogHandled = true;
  };
  ws.addEventListener("message", dialogListener);
  const cancel = click("Cancel"); await until(() => !!dialogHandled, "discard dialog"); await cancel;
  ws.removeEventListener("message", dialogListener); assert.equal(await evaluate("document.querySelector('[name=title]').value"), "Discard test");
  // Employee entry is under the existing employee guard, never the HR routes.
  await authenticate("employee"); await command("Page.navigate", { url: `${base}/employee/dashboard` }); await waitText("Propose an Objective");
  await navigate("/employee/goals/propose"); await waitText("Propose Individual Objective"); await waitField("planId");
  assert.equal(await evaluate("document.querySelector('[name=scope]').disabled"), true);
  assert.equal(await evaluate("Array.from(document.querySelectorAll('main input')).find(el=>el.readOnly)?.value"), "employee-a@example.test");
  assert.equal(await evaluate("!!document.querySelector('[name=ownerId]')"), false);
  await fill("title", "UI05 employee proposal"); await choose("planId", "demo-plan"); await waitField("parentId"); await choose("parentId", "team"); await checkLabels();
  for (const width of [1440, 768, 390, 320]) await viewport(width);
  await screenshot("proposal-mobile"); await viewport(1440); await screenshot("proposal-desktop");
  await click("Save proposal as draft"); await waitText("Objective created"); await click("View Goal Details"); await waitText("No Key Results available"); await click("← Objectives"); await waitText("Objective list");
  assert.match(await text(), /UI05 employee proposal/); assert.doesNotMatch(await text(), /Develop the authentication module|\+ Create Objective/);
  await click("Clear filters"); await waitText("1 matching objective");
  await click("+ Propose Goal"); await waitText("Propose Individual Objective");
  await authenticate("employee", "employee-b"); await waitField("planId");
  await until(() => evaluate("Array.from(document.querySelectorAll('main input')).some(el=>el.readOnly && el.value==='employee-b@example.test')"), "new Employee self");
  // Inspect list through Cancel while the new form is clean.
  await click("Cancel"); await waitText("No objectives in this view.");
  await command("Page.navigate", { url: `${base}/hr/goals/objectives/create` }); await waitText("Employee Dashboard");
  await evaluate("sessionStorage.removeItem('performance_platform_token'); sessionStorage.removeItem('performance_platform_user'); window.dispatchEvent(new Event('performance-auth-change'));");
  await until(() => evaluate("location.pathname === '/login'"), "logout redirect");
  assert.deepEqual(errors, [], "No unhandled browser exceptions");
  const liveGoalRequests = requests.filter(url => /\/api\/(?:goals|goal-plans|employees|teams|departments)(?:[/?]|$)/.test(url));
  assert.deepEqual(liveGoalRequests, [], "No live Goal or organization API requests");
  console.log("PASS: React assignment/proposal, shared counts, UI 03/04 regressions, scopes, resets, locked self, identity isolation, route guards, keyboard/labels, responsive 1600/1440/768/390/320, zero live Goal API requests and zero unhandled exceptions.");
  console.log(`Screenshots: ${artifacts}`);
} catch (error) {
  try { await screenshot("failure"); console.error((await text()).slice(0, 6500)); } catch {}
  throw error;
} finally {
  if (ws?.readyState === WebSocket.OPEN) { try { await command("Browser.close", {}, null); } catch {} ws.close(); }
  browser.kill();
  for (const item of pending.values()) { clearTimeout(item.timer); item.reject(Error("Browser closed")); }
  // Remove only the exact temporary directory returned by mkdtemp above.
  await delay(250);
  if (path.dirname(path.resolve(profile)) === path.resolve(os.tmpdir()) && path.basename(profile).startsWith("ui05-browser-")) {
    await fs.rm(profile, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
  }
}
