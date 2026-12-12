// Actual Next/React integration in installed Chrome/Edge, via its DevTools protocol.
// No production identity controls or browser automation dependency are added.
// Start `npm run dev` first. Override UI09_BASE_URL / UI09_BROWSER when needed.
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
const harnessDir = path.resolve("build/ui09-harness"), harnessSource = path.join(harnessDir, "src");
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
const entry = `
const React=require('react'),{createRoot}=require('react-dom/client');
const {createPrototypePlanStore}=require('./prototype-plans');
const {mutateApproval}=require('./prototype-approvals');
const {ApprovalError}=require('./approvals.types');
const GoalApprovals=require('./goal-approvals').default,GoalDetails=require('./goal-details').default,MyGoals=require('./my-goals').default;
const GoalApprovalActions=require('./goal-approval-actions').default,{useGoalApprovals}=require('./use-goal-approvals');
const scenario=new URLSearchParams(location.search).get('scenario')||'reviewer';
const owner={id:'owner-user',role:'employee',employee:{id:'emp_a',label:'Employee A',departmentIds:['dep_eng'],teamIds:['team_backend']}};
const reviewer={id:'reviewer-user',role:'tech_lead',employee:{id:'emp_lead',label:'Reviewer',departmentIds:['dep_eng'],teamIds:['team_backend']}};
const policy={eligibleOwnerIds:['emp_a'],approvers:{emp_a:{id:'emp_lead',name:'Reviewer',eligible:true,actorId:'reviewer-user'}}};
const plan={id:'p',title:'Delivery Plan',description:'Delivery',status:'active',canViewDetails:true,approvalRequired:true,version:1,visibleObjectives:1,startDate:'2027-01-01',endDate:'2027-12-31',graceDays:0};
const goal={id:'g',title:'Reliable APIs',description:'Exact submitted description',planId:'p',planTitle:'Delivery Plan',scope:'individual',ownerId:'emp_a',ownerName:'Employee A',status:'draft',approval:'not_submitted',version:1,aggregationMode:'own_key_results',parentId:null,departmentId:null,teamId:null,standaloneReason:'Independent priority',definitionAccess:true,canViewDetails:true,reportedProgress:0,verifiedProgress:null,workflow:{revision:0,currentSubmissionId:null},keyResults:[{id:'k',title:'Reduce defects',type:'decrease',baseline:20,target:5,unit:'defects',evidenceRequired:true,hasCheckIns:false,canEdit:true,reportedActual:null,verifiedActual:null,reportedProgress:0,verifiedProgress:null}]};
let context={goals:[goal],plans:[plan],state:{records:[],events:[]},actor:owner,policy};let serial=0;
function act(action,input){context={...context,...mutateApproval(context,'g',action,{expectedVersion:context.goals[0].version,expectedApprovalRevision:context.goals[0].workflow.revision,...input},()=> 'attempt-'+(++serial))};}
act('submit');
if(scenario==='approved'||scenario==='draft-plan'){context.actor=reviewer;act('decide',{submissionId:'attempt-1',decision:'approve',reason:'',confirmed:true});}
context.actor=['owner','approved','draft-plan'].includes(scenario)?owner:reviewer;
if(scenario==='draft-plan')context.plans=[{...plan,status:'draft'}];
const store=createPrototypePlanStore(context.plans,{objectives:context.goals,approvalPolicy:policy,approvalState:context.state,createId:()=> 'attempt-'+(++serial)});
store.setContext('browser-fixed-identity',context.actor);
const real=store.approvalAdapterForContext();let writes=0,failRead=false;
const adapter={async list(signal){if(failRead)throw Error('Refresh failed');return real.list(signal)},async mutate(...args){writes++;if(scenario==='stale')throw new ApprovalError('STALE_SUBMISSION','Concurrent workflow change');const receipt=await real.mutate(...args);if(scenario==='refresh')failRead=true;if(scenario==='uncertain')throw Error('Receipt lost');return receipt;}};
window.harness={store,adapter,get writes(){return writes},recover(){failRead=false}};
const current=()=>true,detail=store.detailAdapterForContext(undefined,true),personal=store.myGoalsAdapterForContext();
function App(){const revision=React.useSyncExternalStore(store.subscribe,store.getSnapshot,store.getSnapshot),[view,setView]=React.useState('approvals');const c=useGoalApprovals(adapter,context.actor.employee.id,revision,current);
const actions=g=>React.createElement(GoalApprovalActions,{row:c.data?.myGoals.find(r=>r.id===(typeof g==='string'?g:g.id)),version:typeof g==='string'?undefined:g.version,controller:c,onReview:()=>setView('approvals')});
if(view==='details')return React.createElement(GoalDetails,{goalId:'g',identityKey:'fixed',adapter:detail,isCurrent:current,refreshKey:revision,approvalActions:actions,onBack:()=>setView('approvals')});
if(view==='mine')return React.createElement(MyGoals,{adapter:personal,identityKey:'fixed',employeeId:context.actor.employee.id,refreshKey:revision,onView:()=>setView('details'),detailsReady:true,onApprovals:()=>setView('approvals'),approvalActions:actions});
return React.createElement(GoalApprovals,{adapter,employeeId:context.actor.employee.id,identityKey:'fixed',refreshKey:revision,isCurrent:current,onViewGoal:()=>setView('details'),onMyGoals:()=>setView('mine')});}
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

const base = process.env.UI09_BASE_URL ?? "http://localhost:3000";
const browserCandidates = [process.env.UI09_BROWSER, "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].filter(Boolean);
let executable;
for (const candidate of browserCandidates) { try { await fs.access(candidate); executable = candidate; break; } catch {} }
assert.ok(executable, "Set UI09_BROWSER to an installed Chromium browser");
const profile = await fs.mkdtemp(path.join(os.tmpdir(), "ui09-browser-"));
const artifacts = path.resolve("build/ui09-browser");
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
  await evaluate(`sessionStorage.setItem('performance_platform_token','ui09-browser-test'); sessionStorage.setItem('performance_platform_user',${JSON.stringify(JSON.stringify({ id, email: `${id}@example.test`, role }))}); window.dispatchEvent(new Event('performance-auth-change'));`);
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
  // Actual Next routes retain the existing identity and shell boundaries.
  await command("Page.navigate", { url: `${base}/login` }); await waitText("Sign"); await authenticate("hr");
  // The unrelated dashboard directory is mocked; this navigation uses no live API.
  await command("Fetch.enable", { patterns: [{ urlPattern: "*/api/employees*" }] });
  await command("Page.navigate", { url: `${base}/hr/dashboard` }); await waitText("HR Dashboard");
  await evaluate("document.querySelector('button[aria-controls=\"goals-submenu\"]').click()");
  await click("Approvals"); await waitText("No matching pending decisions.");
  await command("Fetch.disable");
  assert.equal(await evaluate("location.pathname"), "/employee/goals/approvals", "HR dashboard sidebar opens Approvals");
  requests.length = 0; // Exclude the explicitly mocked dashboard directory request.
  await command("Page.navigate", { url: `${base}/hr/goals/overview` }); await waitText("Approvals");
  await click("Approvals"); await waitText("No matching pending decisions.");
  assert.equal(await evaluate("location.pathname"), "/employee/goals/approvals", "HR sidebar opens Approvals without a dashboard redirect");
  assert.equal(await evaluate("getComputedStyle(document.querySelector('aside')).backgroundColor"), "rgb(255, 255, 255)");
  await command("Page.reload"); await waitText("No matching pending decisions.");
  assert.equal(await evaluate("location.pathname"), "/employee/goals/approvals", "HR retains access after reloading Approvals");
  await command("Page.navigate", { url: `${base}/login` }); await waitText("Sign"); await authenticate("employee");
  await command("Page.navigate", { url: `${base}/employee/goals` }); await waitText("No personally owned Goals yet.");
  await click("Goal approvals"); await waitText("No matching pending decisions."); await checkLabels();
  assert.equal(await evaluate("location.pathname"), "/employee/goals/approvals");
  await click("My Goals"); await waitText("No personally owned Goals yet."); await click("+ Propose Goal");
  await waitText("Propose Individual Objective"); await fill("title", "UI09 accountable draft"); await choose("planId", "demo-plan"); await choose("parentId", "team");
  await click("Save proposal as draft"); await waitText("Objective created"); await click("Back to My Goals"); await waitText("1 matching Goals");
  await click("Goal approvals"); await waitText("No matching pending decisions."); await click("My submissions"); await waitText("UI09 accountable draft");
  assert.match(await text(), /Trusted owner eligibility and approver policy are required/);
  assert.equal(await evaluate("Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='Submit for approval')"), false);
  await screenshot("actual-personal-submissions");
  await authenticate("employee", "employee-b"); await waitText("No matching pending decisions."); await click("My submissions"); await waitText("No matching personal Goals."); assert.doesNotMatch(await text(), /UI09 accountable draft/);
  await authenticate("hr"); await command("Page.navigate", { url: `${base}/employee/goals/approvals` }); await waitText("No matching pending decisions.");
  assert.equal(await evaluate("document.querySelectorAll('a[href=\"/employee/goals/approvals\"]').length"), 1);
  assert.equal(await evaluate("getComputedStyle(document.querySelector('aside')).backgroundColor"), "rgb(255, 255, 255)");
  for (const role of ["department_manager", "tech_lead"]) { await authenticate(role); await command("Page.navigate", { url: `${base}/employee/goals/approvals` }); await waitText("No matching pending decisions."); }
  await evaluate("sessionStorage.removeItem('performance_platform_token');sessionStorage.removeItem('performance_platform_user');window.dispatchEvent(new Event('performance-auth-change'));");
  await until(() => evaluate("location.pathname==='/login'"), "logout guard");
  // Fixed trusted contexts exercise actual React views/store without altering app auth.
  async function scenario(name) { await command("Page.navigate", { url: `${harnessURL}/?scenario=${name}` }); await until(async () => { const value = await text(); return value.includes("No matching pending decisions.") || value.includes("Review submission"); }, `scenario ${name}`); }
  await scenario("reviewer"); await viewport(1440); await screenshot("inbox-desktop");
  await fill("approvalSearch", "Employee A"); await waitText("No matching pending decisions."); assert.equal(await evaluate("document.querySelector('[aria-label=\"Approval summary\"] strong').textContent"), "1");
  await fill("approvalSearch", "api"); await waitText("Review submission"); await choose("approvalPlan", "p"); await click("Clear filters");
  await click("Review submission"); await waitText("Immutable submitted version 1"); await checkLabels();
  assert.equal(await evaluate("document.activeElement.tagName"), "H2");
  await choose("decision", "request_changes");
  await evaluate("document.querySelector('[name=confirmed]').click()");
  assert.equal(await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Record decision').disabled"), true);
  await fill("reason", "Please clarify the target."); assert.equal(await evaluate("document.querySelector('[name=confirmed]').checked"), false);
  await evaluate("document.querySelector('[name=confirmed]').focus()");
  await command("Input.dispatchKeyEvent", { type: "keyDown", key: " ", code: "Space", text: " ", windowsVirtualKeyCode: 32 });
  await command("Input.dispatchKeyEvent", { type: "keyUp", key: " ", code: "Space", windowsVirtualKeyCode: 32 });
  assert.equal(await evaluate("document.querySelector('[name=confirmed]').checked"), true); await screenshot("review-desktop");
  for (const width of [1600, 1440, 768, 390, 320]) await viewport(width);
  await screenshot("review-mobile"); await viewport(1440);
  await evaluate("(() => {const b=Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Record decision');b.click();b.click()})()");
  await waitText("Decision recorded."); assert.equal(await evaluate("window.harness.writes"), 1);
  await click("History"); await waitText("Changes requested"); await click("View snapshot"); await waitText("Please clarify the target."); await screenshot("history-desktop");
  await scenario("owner"); await click("My submissions"); await click("View Goal"); await waitText("Business version");
  assert.equal(await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='+ Add Key Result').disabled"), true);
  await click("← Objectives"); await click("My submissions"); await click("View pending submission"); await waitText("Withdraw submission");
  acceptDialogs = true; await click("Withdraw submission"); await waitText("Submission withdrawn.");
  await click("History"); await waitText("Withdrawn"); await click("View snapshot"); await waitText("Immutable submitted version 1");
  await click("My submissions"); await click("View Goal"); await waitText("Business version"); await click("Edit"); await fill("target", "3"); await click("Save Key Result"); await waitText("Key Result saved.");
  assert.match(await text(), /Business version\s+2/); await click("← Objectives"); await click("My submissions"); await click("Submit for approval"); await waitText("Exact Goal version submitted");
  assert.equal(await evaluate("window.harness.writes"), 2);
  assert.deepEqual(await evaluate("window.harness.adapter.list(new AbortController().signal).then(w=>w.submissions.map(s=>[s.status,s.version,s.snapshot.keyResults[0].target]))"), [["withdrawn", 1, 5], ["pending", 2, 3]]);
  await click("My Goals"); await waitText("1 matching Goals"); assert.equal(await evaluate("document.querySelector('[aria-label=\"Personal Goal summary\"] section:nth-child(3) strong').textContent"), "1");
  await scenario("approved"); await click("My submissions"); await waitText("Activate Goal"); assert.match(await text(), /Version 1 · Draft · Approved/); await screenshot("approved-draft-desktop");
  await evaluate("(() => {const b=Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Activate Goal');b.click();b.click()})()"); await waitText("Approved Goal activated."); assert.equal(await evaluate("window.harness.writes"), 1);
  await click("My Goals"); await waitText("1 matching Goals"); assert.equal(await evaluate("window.harness.store.getObjectives()[0].status"), "active");
  await scenario("draft-plan"); await click("My submissions"); await waitText("Activate the Plan through its authorized workflow first.");
  assert.equal(await evaluate("Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='Activate Goal')"), false);
  await scenario("reviewer"); await click("Review submission"); await choose("decision", "reject"); await fill("reason", "The definition needs replacement."); await evaluate("document.querySelector('[name=confirmed]').click()"); await click("Record decision"); await waitText("Decision recorded."); await click("History"); await waitText("Rejected"); await click("View snapshot"); await waitText("The definition needs replacement.");
  for (const name of ["refresh", "uncertain", "stale"]) {
    await scenario(name); await click("Review submission"); await fill("reason", "Reviewed exact snapshot"); await evaluate("document.querySelector('[name=confirmed]').click()"); await click("Record decision");
    if (name === "refresh") { await waitText("The action succeeded, but refresh failed."); await evaluate("window.harness.recover()"); await click("Retry loading approvals"); await waitText("No matching pending decisions."); }
    else { await waitText(name === "uncertain" ? "Action outcome is uncertain." : "Action was not recorded."); if (name === "stale") assert.equal(await evaluate("document.querySelector('[name=reason]').value"), "Reviewed exact snapshot"); await click("Reload workspace before retrying"); await waitText(name === "uncertain" ? "No matching pending decisions." : "Review submission"); }
    assert.equal(await evaluate("window.harness.writes"), 1);
  }
  assert.deepEqual(errors, [], "No unhandled browser exceptions");
  assert.deepEqual(requests.filter(url => /\/api\/(?:goals|goal-plans|employees|teams|departments)(?:[/?]|$)/.test(url)), [], "No live Goal/org API calls");
  console.log("PASS: Next approval route/My Goals integration, four-role boundaries and identity reset; actual React inbox/review, reason/confirmation, duplicate locks, withdrawal/UI 06 revision/resubmission, immutable history, shared My Goals counts, separate activation/draft Plan lock, stale decisions, uncertain writes, failed refresh recovery, keyboard focus/labels, responsive 1600/1440/768/390/320, zero live API requests or unhandled exceptions.");
  console.log(`Screenshots: ${artifacts}; isolated actual-component bundle: ${harnessDir}`);
} catch (error) {
  try { await screenshot("failure"); console.error((await text()).slice(0, 6500)); } catch {}
  throw error;
} finally {
  server.close();
  if (ws?.readyState === WebSocket.OPEN) { try { await command("Browser.close", {}, null); } catch {} ws.close(); }
  browser.kill();
  for (const item of pending.values()) { clearTimeout(item.timer); item.reject(Error("Browser closed")); }
  await delay(250);
  if (path.dirname(path.resolve(profile)) === path.resolve(os.tmpdir()) && path.basename(profile).startsWith("ui09-browser-")) {
    await fs.rm(profile, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
  }
}
