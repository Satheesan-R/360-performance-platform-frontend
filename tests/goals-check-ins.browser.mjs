// Actual Next/React integration in installed Chrome/Edge, via its DevTools protocol.
// No production identity controls or browser automation dependency are added.
// Start `npm run dev` first. Override UI10_BASE_URL / UI10_BROWSER when needed.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import http from "node:http";
import { createRequire } from "node:module";
import ts from "typescript";

// Browser-only test bundle made from actual application components and the same
// store factory. No route, identity control, test hook or fixture enters Next.
const require = createRequire(import.meta.url);
const harnessDir = path.resolve("build/ui10-harness"), harnessSource = path.join(harnessDir, "src");
await fs.mkdir(harnessSource, { recursive: true });
for (const name of await fs.readdir("components/goals")) {
  if (/\.tsx?$/.test(name)) {
    const source = await fs.readFile(path.join("components/goals", name), "utf8");
    await fs.writeFile(path.join(harnessSource, name.replace(/\.tsx?$/, ".js")), ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText);
  } else if (name.endsWith(".module.css")) {
    const css = await fs.readFile(path.join("components/goals", name), "utf8");
    const prefix = name.replaceAll(/[^A-Za-z0-9]/g, "_");
    const classes = Object.fromEntries([...css.matchAll(/\.([A-Za-z][\w-]*)/g)].map(m => [m[1], `${prefix}__${m[1]}`]));
    const scopedCSS = css.replace(/\.([A-Za-z][\w-]*)/g, (_, key) => `.${classes[key]}`);
    await fs.writeFile(path.join(harnessSource, name), `const style=document.createElement('style');style.textContent=${JSON.stringify(scopedCSS)};document.head.append(style);module.exports={__esModule:true,default:${JSON.stringify(classes)}};`);
  }
}
const fixtureFile = await fs.readFile("tests/goals-check-ins.test.mjs", "utf8");
const fixture = fixtureFile.slice(fixtureFile.indexOf("const owner ="), fixtureFile.indexOf("const input ="));
const entry = `
const React=require('react'),{createRoot}=require('react-dom/client');
const {createPrototypePlanStore}=require('./prototype-plans'),{mutateApproval}=require('./prototype-approvals'),{appendCheckIn}=require('./prototype-check-ins');
const {CheckInError}=require('./check-ins.types');
const ManualCheckIns=require('./manual-check-ins').default,GoalDetails=require('./goal-details').default,MyGoals=require('./my-goals').default;
const CheckInActions=require('./check-in-actions').default,{useCheckIns}=require('./use-check-ins');
${fixture}
const params=new URLSearchParams(location.search), scenario=params.get('scenario')||'owner';
let c=scenario==='decrease'?context({}, {...goal,keyResults:[{...definition,type:'decrease',baseline:20,target:5,unit:'defects'},milestone]}):context();
function seed(actual){ c={...c,...appendCheckIn(c,'g','k',{actual,comment:'Recorded achievement',evidenceLinks:['https://example.com/report'],expectedVersion:1,expectedApprovalRevision:3,expectedCheckInRevision:c.goals[0].checkInRevision},()=> 'seed-'+(++serial))}; }
seed(scenario==='decrease'?11:6);c.state.records[0].status='accepted';c.state.records[0].decision={actorId:'historical-verifier',at:'2027-03-15T08:30:00Z',reason:'Accepted evidence'};
c.goals[0].verifiedProgress=30;c.goals[0].keyResults[0].verifiedActual=scenario==='decrease'?11:6;c.goals[0].keyResults[0].verifiedProgress=60;c.goals[0].keyResults[1].verifiedProgress=0;
seed(8);
if(scenario==='delegate')c.actor=delegate;
if(scenario==='denied')c.actor={...delegate,employee:{...delegate.employee,id:'unrelated'}};
if(scenario==='unknown')c.goals[0].knownCheckInHistory=undefined;
if(scenario==='closed')c.plans=[{...plan,status:'closed'}];
if(scenario==='date')c.now=new Date('2027-04-03T00:00:00Z');
const store=createPrototypePlanStore(c.plans,{objectives:c.goals,approvalState:c.approvals.state,approvalPolicy,checkInPolicy:c.policy,checkInState:c.state,businessNow:()=>c.now,createId:()=> 'new-'+(++serial)});
store.setContext('fixed-test-employee',c.actor);
const real=store.checkInAdapterForContext(),personal=store.myGoalsAdapterForContext(),detail=store.detailAdapterForContext(undefined,true);
let writes=0,failRead=false;const payloads=[];
const adapter={async list(signal){if(failRead)throw Error('Refresh failed');return real.list(signal)},async submit(...args){writes++;payloads.push(args[2]);if(scenario==='stale')throw new CheckInError('STALE_REVISION','Concurrent change');const receipt=await real.submit(...args);if(scenario==='refresh')failRead=true;if(scenario==='uncertain')throw Error('Receipt lost');return receipt}};
window.harness={store,adapter,payloads,get writes(){return writes},recover(){failRead=false},async bump(){const w=await real.list(new AbortController().signal),g=w.goals[0];await real.submit('g','k',{actual:9,comment:'Concurrent writer',evidenceLinks:['https://example.com'],expectedVersion:g.version,expectedApprovalRevision:g.approvalRevision,expectedCheckInRevision:g.checkInRevision})}};
const current=()=>true;
function App(){const revision=React.useSyncExternalStore(store.subscribe,store.getSnapshot,store.getSnapshot),[view,setView]=React.useState('check-ins'),[selection,setSelection]=React.useState({goalId:params.get('goalId')||undefined,krId:params.get('krId')||undefined,correctsId:params.get('correctsId')||undefined});
const data=useCheckIns(adapter,c.actor.employee.id,revision,current),open=s=>{setSelection(s);setView('check-ins')};
const actions=(id,krId)=>React.createElement(CheckInActions,{goal:data.data?.goals.find(g=>g.id===id),krId,onOpen:open});
if(view==='details')return React.createElement(GoalDetails,{goalId:'g',identityKey:'fixed',adapter:detail,isCurrent:current,refreshKey:revision,checkInActions:actions,onBack:()=>open({})});
if(view==='mine')return React.createElement(MyGoals,{adapter:personal,identityKey:'fixed',employeeId:c.actor.employee.id,refreshKey:revision,onView:()=>setView('details'),detailsReady:true,onCheckIns:()=>open({}),checkInActions:actions});
return React.createElement(ManualCheckIns,{adapter,employeeId:c.actor.employee.id,identityKey:'fixed',selection,refreshKey:revision,isCurrent:current,onViewGoal:()=>setView('details'),onMyGoals:()=>setView('mine')});}
createRoot(document.getElementById('root')).render(React.createElement(App));`;
await fs.writeFile(path.join(harnessSource, "entry.js"), entry);
const webpack = require("next/dist/compiled/webpack/webpack").webpack;
await new Promise((resolve, reject) => {
  const compiler = webpack({ mode: "development", devtool: false, plugins: [new webpack.DefinePlugin({ "process.env": JSON.stringify({ NODE_ENV: "development", __NEXT_ROUTER_BASEPATH: "" }) })], entry: path.join(harnessSource, "entry.js"), output: { path: harnessDir, filename: "bundle.js" }, module: { rules: [{ test: /\.css$/, type: "javascript/auto" }] } });
  compiler.run((error, stats) => compiler.close(() => error || stats.hasErrors() ? reject(error ?? Error(stats.toString({ all: false, errors: true }))) : resolve()));
});
const server = http.createServer(async (request, response) => {
  response.setHeader("Cache-Control", "no-store");
  if (request.url === "/bundle.js") { response.setHeader("Content-Type", "text/javascript"); response.end(await fs.readFile(path.join(harnessDir, "bundle.js"))); }
  else { response.setHeader("Content-Type", "text/html"); response.end('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;background:#f8fafc;padding:24px}*{box-sizing:border-box}@media(max-width:400px){body{padding:10px}}</style><div id="root"></div><script src="/bundle.js"></script>'); }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const harnessURL = `http://127.0.0.1:${server.address().port}`;

const base = process.env.UI10_BASE_URL ?? "http://localhost:3000";
const browserCandidates = [process.env.UI10_BROWSER, "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].filter(Boolean);
let executable;
for (const candidate of browserCandidates) { try { await fs.access(candidate); executable = candidate; break; } catch {} }
assert.ok(executable, "Set UI10_BROWSER to an installed Chromium browser");
const profile = await fs.mkdtemp(path.join(os.tmpdir(), "ui10-browser-"));
const artifacts = path.resolve("build/ui10-browser");
await fs.mkdir(artifacts, { recursive: true });
const browser = spawn(executable, ["--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"], { windowsHide: true, stdio: "ignore" });
const errors = [], requests = [], pending = new Map();
let ws, sequence = 0, session;
let acceptDialogs = false;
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
async function authenticate(role, id = `${role}-a`) {
  await evaluate(`sessionStorage.setItem('performance_platform_token','ui10-browser-test'); sessionStorage.setItem('performance_platform_user',${JSON.stringify(JSON.stringify({ id, email: `${id}@example.test`, role }))}); window.dispatchEvent(new Event('performance-auth-change'));`);
}
async function viewport(width) {
  await command("Emulation.setDeviceMetricsOverride", { width, height: 1000, deviceScaleFactor: 1, mobile: false });
  await delay(120);
  const bounds = await evaluate("({scroll:document.documentElement.scrollWidth,client:document.documentElement.clientWidth,inner:innerWidth,body:document.body.getBoundingClientRect().width,main:document.querySelector('main')?.getBoundingClientRect().width})");
  assert.equal(bounds.scroll <= bounds.client, true, `document overflow at ${width}px: ${JSON.stringify(bounds)}`);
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
    else if (message.method === "Fetch.requestPaused") command("Fetch.fulfillRequest", { requestId: message.params.requestId, responseCode: 200, responseHeaders: [{ name: "Content-Type", value: "application/json" }], body: Buffer.from("[]").toString("base64") }).catch(() => {});
    else if (message.method === "Network.requestWillBeSent") requests.push(message.params.request.url);
    else if (message.method === "Page.javascriptDialogOpening") command("Page.handleJavaScriptDialog", { accept: acceptDialogs }).catch(() => {});
  });
  const target = await command("Target.createTarget", { url: "about:blank" }, null);
  const attached = await command("Target.attachToTarget", { targetId: target.targetId, flatten: true }, null); session = attached.sessionId;
  await command("Page.enable"); await command("Runtime.enable"); await command("Network.enable");
  // Ordinary Next routes retain existing auth, shell, shared drafts and locked states.
  await command("Page.navigate", { url: `${base}/login` }); await waitText("Sign"); await authenticate("employee");
  await command("Page.navigate", { url: `${base}/employee/goals` }); await waitText("No personally owned Goals yet.");
  await click("Manual Check-ins"); await waitText("No authorized Goals available for check-ins."); await checkLabels();
  assert.equal(await evaluate("location.pathname"), "/employee/goals/check-ins");
  await click("My Goals"); await waitText("No personally owned Goals yet."); await click("+ Propose Goal"); await waitText("Propose Individual Objective");
  await fill("title", "UI10 own draft"); await choose("planId", "demo-plan"); await choose("parentId", "team"); await click("Save proposal as draft"); await waitText("Objective created"); await click("Back to My Goals"); await waitText("1 matching Goals");
  await click("Manual Check-ins"); await waitText("UI10 own draft"); await waitText("No Key Results defined."); await click("View Goal Details"); await waitText("No Key Results available for this Goal.");
  assert.equal(await evaluate("new URLSearchParams(location.search).get('from')"), "check-ins"); await click("← Objectives"); await waitText("Manual Check-ins");
  assert.equal(await evaluate("location.pathname"), "/employee/goals/check-ins");
  await authenticate("employee", "employee-b"); await waitText("No authorized Goals available for check-ins."); assert.doesNotMatch(await text(), /UI10 own draft/);
  for (const role of ["hr", "department_manager", "tech_lead"]) {
    await authenticate(role); await command("Page.navigate", { url: `${base}/employee/goals/check-ins` }); await waitText("No authorized Goals available for check-ins.");
    assert.equal(await evaluate("document.querySelectorAll('a[href=\"/employee/goals/check-ins\"]').length"), 1);
    if (role === "hr") assert.equal(await evaluate("getComputedStyle(document.querySelector('aside')).backgroundColor"), "rgb(255, 255, 255)");
  }
  await evaluate("sessionStorage.removeItem('performance_platform_token');sessionStorage.removeItem('performance_platform_user');window.dispatchEvent(new Event('performance-auth-change'));"); await until(() => evaluate("location.pathname==='/login'"), "logout guard");
  async function scenario(name, query = "") { await command("Page.navigate", { url: `${harnessURL}/?scenario=${name}${query}` }); await until(async () => { const t = await text(); return t.includes("Check-in summary") || t.includes("Eligible Goals") || t.includes("Submit check-in"); }, `scenario ${name}`); }
  function clickKR(label, title) { return evaluate(`Array.from(document.querySelector('[aria-label='+CSS.escape(${JSON.stringify(`Check-in actions: ${title}`)})+']').querySelectorAll('button')).find(b=>b.textContent===${JSON.stringify(label)}).click()`); }
  async function history() {
    await evaluate("document.querySelector('summary').focus()");
    await command("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", text: "\r", windowsVirtualKeyCode: 13 });
    await command("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
    assert.equal(await evaluate("document.querySelector('details').open"), true, "Keyboard expands history");
  }
  async function doubleSubmit() { await evaluate("(() => {const b=Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Submit for verification');b.click();b.click()})()"); }
  await scenario("owner"); await viewport(1440); await checkLabels();
  assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('[aria-label=\"Check-in summary\"] strong')).map(e=>e.textContent)"), ["1", "2", "1"]);
  await screenshot("workspace-desktop"); await fill("checkInSearch", "Employee A"); await waitText("Reliable APIs"); await fill("checkInSearch", "no match"); await waitText("No matching Goals.");
  assert.equal(await evaluate("document.querySelector('[aria-label=\"Check-in summary\"] strong').textContent"), "1"); await click("Clear filters"); await choose("checkInPlan", "p");
  await click("New check-in"); await waitText("Submit check-in"); await checkLabels(); await fill("actual", "10"); await fill("comment", "All APIs completed.");
  await click("Submit for verification"); await waitText("Evidence is required."); assert.equal(await evaluate("window.harness.writes"), 0);
  await fill("evidenceLinks", "http://example.com/report"); await click("Submit for verification"); await waitText("valid HTTPS");
  await fill("evidenceLinks", "https://example.com/report"); await waitText("Reported KR preview: 100%"); await screenshot("submit-desktop");
  for (const width of [1600, 1440, 768, 390, 320]) await viewport(width);
  await screenshot("submit-mobile"); await viewport(1440); await doubleSubmit(); await waitText("Check-in saved as pending.");
  assert.equal(await evaluate("window.harness.writes"), 1); assert.equal(await evaluate("window.harness.store.getObjectives()[0].reportedProgress"), 50); assert.equal(await evaluate("window.harness.store.getObjectives()[0].verifiedProgress"), 30);
  assert.deepEqual(await evaluate("Object.keys(window.harness.payloads[0]).sort()"), ["actual", "comment", "evidenceLinks", "expectedApprovalRevision", "expectedCheckInRevision", "expectedVersion"]);
  await click("Correct latest"); await waitText("Correcting record #3: 10 APIs"); await fill("actual", "9"); await fill("evidenceLinks", "https://example.com/corrected"); await click("Submit for verification"); await waitText("Explain the correction.");
  await fill("comment", "One API did not pass testing."); await screenshot("correction-desktop"); await doubleSubmit(); await waitText("Check-in saved as pending.");
  assert.equal(await evaluate("window.harness.writes"), 2); assert.equal(await evaluate("window.harness.store.getObjectives()[0].reportedProgress"), 45); assert.equal(await evaluate("window.harness.store.getObjectives()[0].workflow.revision"), 3);
  await history(); await waitText("Corrects record new-"); await screenshot("history-desktop");
  assert.deepEqual(await evaluate("window.harness.adapter.list(new AbortController().signal).then(w=>w.goals[0].keyResults[0].history.map(r=>[r.sequence,r.actual,r.status]))"), [[1, 6, "accepted"], [2, 8, "pending"], [3, 10, "pending"], [4, 9, "pending"]]);
  for (const width of [768, 390, 320]) await viewport(width); await screenshot("history-mobile"); await viewport(1440);
  await click("My Goals"); await waitText("1 matching Goals"); await click("Show Key Results (2)"); await clickKR("New check-in", "Publish docs"); await waitText("Submit check-in");
  assert.equal(await evaluate("document.querySelector('[name=actual]').tagName"), "SELECT"); await choose("actual", "1"); await click("Submit for verification"); await waitText("Check-in saved as pending.");
  assert.equal(await evaluate("window.harness.store.getObjectives()[0].reportedProgress"), 95); assert.equal(await evaluate("window.harness.store.getObjectives()[0].verifiedProgress"), 30);
  await click("View Goal Details"); await waitText("Goal progress"); await clickKR("New check-in", "Complete APIs"); await waitText("Submit check-in"); await fill("actual", "14"); await fill("evidenceLinks", "https://example.com/above-target"); await click("Submit for verification"); await waitText("Check-in saved as pending.");
  assert.equal(await evaluate("window.harness.store.getObjectives()[0].reportedProgress"), 100); assert.equal(await evaluate("window.harness.store.getObjectives()[0].status"), "active");
  await click("New check-in"); await fill("actual", "15"); acceptDialogs = false; await click("Cancel"); assert.equal(await evaluate("document.querySelector('[name=actual]').value"), "15");
  acceptDialogs = true; await click("Cancel"); await waitText("Eligible Goals"); acceptDialogs = false;
  await scenario("owner", "&goalId=g&krId=k"); await waitText("Submit check-in"); await fill("actual", "10"); await evaluate("window.harness.bump()"); await waitText("history changed while this form was open");
  assert.equal(await evaluate("document.querySelector('[name=actual]').value"), "10"); assert.equal(await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Submit for verification').disabled"), true);
  await scenario("decrease"); await click("New check-in"); await fill("actual", "11"); await waitText("Reported KR preview: 60%"); await fill("evidenceLinks", "https://example.com/defects"); await click("Submit for verification"); await waitText("Check-in saved as pending."); assert.equal(await evaluate("window.harness.store.getObjectives()[0].reportedProgress"), 30);
  await scenario("delegate"); await waitText("Eligible Goals"); await click("New check-in"); await fill("actual", "9"); await fill("evidenceLinks", "https://example.com/delegate"); await click("Submit for verification"); await waitText("Check-in saved as pending.");
  assert.equal(await evaluate("window.harness.adapter.list(new AbortController().signal).then(w=>w.goals[0].keyResults[0].history.at(-1).actorName)"), "Authorized delegate"); await click("My Goals"); await waitText("No personally owned Goals yet.");
  for (const name of ["unknown", "closed", "date"]) { await scenario(name); assert.equal(await evaluate("Array.from(document.querySelectorAll('button')).filter(b=>b.textContent==='New check-in').every(b=>b.disabled)"), true); }
  await scenario("denied"); await waitText("No authorized Goals available for check-ins.");
  await scenario("owner", "&goalId=hidden&krId=k"); await waitText("No alternative record was selected."); assert.equal(await evaluate("!!document.querySelector('[name=actual]')"), false);
  for (const name of ["refresh", "uncertain", "stale"]) {
    await scenario(name); await click("New check-in"); await fill("actual", "10"); await fill("evidenceLinks", "https://example.com/report"); await click("Submit for verification");
    if (name === "refresh") { await waitText("Refresh failed; retry loading only."); await evaluate("window.harness.recover()"); await click("Retry loading check-ins"); await waitText("Eligible Goals"); }
    else { await waitText(name === "uncertain" ? "Submission outcome is uncertain." : "Submission was rejected."); assert.equal(await evaluate("document.querySelector('[name=actual]').value"), "10"); await click("Check history"); await waitText("Eligible Goals"); }
    assert.equal(await evaluate("window.harness.writes"), 1);
  }
  assert.deepEqual(errors, [], "No unhandled browser exceptions");
  assert.deepEqual(requests.filter(url => /\/api\/(?:goals|goal-plans|employees|teams|departments)(?:[/?]|$)/.test(url)), [], "No live Goal/org API calls");
  console.log("PASS: Next check-in route/auth/shell/My Goals/Goal Details integration; actual React new/correction/history, absolute increase/decrease/milestone, evidence validation, three versions, duplicate prevention, historical decisions, unchanged verified progress, shared reported updates, no completion at 100%, delegated scope, locks/date/unknown history, preselection/stale forms, uncertain writes, refresh-only recovery, dirty cancel, keyboard history/labels and responsive 1600/1440/768/390/320; zero live API calls or exceptions.");
  console.log(`Screenshots: ${artifacts}; actual-component test bundle: ${harnessDir}`);
} catch (error) {
  try { await screenshot("failure"); console.error((await text()).slice(0, 6500)); } catch {}
  throw error;
} finally {
  server.close();
  if (ws?.readyState === WebSocket.OPEN) { try { await command("Browser.close", {}, null); } catch {} ws.close(); }
  browser.kill();
  for (const item of pending.values()) { clearTimeout(item.timer); item.reject(Error("Browser closed")); }
  await delay(250);
  if (path.dirname(path.resolve(profile)) === path.resolve(os.tmpdir()) && path.basename(profile).startsWith("ui10-browser-")) {
    await fs.rm(profile, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
  }
}
