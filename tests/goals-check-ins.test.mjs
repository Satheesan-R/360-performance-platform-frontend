import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL("../components/goals/", import.meta.url));
function modules(overrides = {}) {
  const cache = new Map();
  function load(filename) {
    const absolute = path.resolve(root, filename);
    if (cache.has(absolute)) return cache.get(absolute);
    const exports = {}; cache.set(absolute, exports);
    const compiled = ts.transpileModule(fs.readFileSync(absolute, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    }).outputText;
    vm.runInNewContext(compiled, {
      exports, structuredClone, TextEncoder, AbortController, URLSearchParams, URL, crypto: { randomUUID }, ...overrides,
      require(name) {
        if (overrides.imports?.[name]) return overrides.imports[name];
        if (name === "react") return overrides.react ?? React;
        if (name === "next/link") return { default: ({ children, ...props }) => React.createElement("a", props, children) };
        if (name.endsWith(".css")) return { default: new Proxy({}, { get: (_, key) => String(key) }) };
        if (name.startsWith("./")) return load(`${name}.${fs.existsSync(path.resolve(root, `${name}.ts`)) ? "ts" : "tsx"}`);
        return require(name);
      },
    }, { filename: absolute });
    return exports;
  }
  return load;
}

const load = modules();
const { createPrototypePlanStore } = load("prototype-plans.ts");
const { mutateApproval } = load("prototype-approvals.ts");
const { appendCheckIn, checkInWorkspace, withinWindow, businessDate } = load("prototype-check-ins.ts");
const { progress, parseActual, safeEvidenceLink, validateForm, checkInRequest, verifyCheckIns, validResult } = load("check-in-validation.ts");
const owner = { id: "owner-user", role: "employee", employee: { id: "emp_a", label: "Employee A", departmentIds: ["dep_eng"], teamIds: ["team_backend"] } };
const reviewer = { id: "reviewer-user", role: "tech_lead", employee: { ...owner.employee, id: "emp_lead", label: "Reviewer" } };
const delegate = { id: "delegate-user", role: "department_manager", employee: { ...owner.employee, id: "emp_delegate", label: "Authorized delegate" } };
const plan = { id: "p", title: "Delivery", description: "Delivery Plan", status: "active", canViewDetails: true, approvalRequired: true, version: 1, visibleObjectives: 1, startDate: "2027-01-01", endDate: "2027-03-31", graceDays: 2 };
const definition = { id: "k", title: "Complete APIs", type: "increase", baseline: 0, target: 10, unit: "APIs", evidenceRequired: true, hasCheckIns: false, canEdit: true, reportedActual: null, verifiedActual: null, reportedProgress: 0, verifiedProgress: null };
const milestone = { ...definition, id: "m", title: "Publish docs", type: "milestone", target: 1, unit: "completion", evidenceRequired: false };
const goal = { id: "g", title: "Reliable APIs", description: "An accountable outcome", planId: "p", planTitle: "Delivery", scope: "individual", ownerId: "emp_a", ownerName: "Employee A", status: "draft", approval: "not_submitted", version: 1, aggregationMode: "own_key_results", parentId: null, standaloneReason: "Independent priority", keyResults: [definition, milestone], definitionAccess: true, canViewDetails: true, reportedProgress: 0, verifiedProgress: null, workflow: { revision: 0, currentSubmissionId: null }, knownCheckInHistory: true, checkInRevision: 0 };
const approvalPolicy = { eligibleOwnerIds: ["emp_a"], approvers: { emp_a: { id: "emp_lead", name: "Reviewer", eligible: true, actorId: reviewer.id } } };
const checkPolicy = { grants: [owner, delegate].map(a => ({ employeeId: a.employee.id, goalId: "g", readHistory: true, write: true, viewDetails: true })), ownProgressOnlyGoalIds: ["g"] };
let serial = 0;
function context(patch = {}, initialGoal = goal) {
  let a = { goals: structuredClone([initialGoal]), plans: structuredClone([plan]), actor: owner, policy: approvalPolicy, state: { records: [], events: [] } };
  function action(action, input = {}) { a = { ...a, ...mutateApproval(a, "g", action, { expectedVersion: 1, expectedApprovalRevision: a.goals[0].workflow.revision, ...input }, () => "submission", "2027-01-01T00:00:00Z") }; }
  action("submit"); a.actor = reviewer; action("decide", { submissionId: "submission", decision: "approve", reason: "", confirmed: true }); a.actor = owner; action("activate");
  return { goals: a.goals, plans: a.plans, approvals: a, actor: owner, policy: structuredClone(checkPolicy), state: { records: [] }, now: new Date("2027-03-15T08:00:00Z"), ...patch };
}
const input = (c, actual = 8, patch = {}) => ({ actual, comment: "Achievement", evidenceLinks: ["https://example.com/report"], expectedVersion: c.goals[0].version, expectedApprovalRevision: c.goals[0].workflow.revision, expectedCheckInRevision: c.goals[0].checkInRevision, ...patch });
const append = (c, actual = 8, patch = {}, krId = "k") => ({ ...c, ...appendCheckIn(c, "g", krId, input(c, actual, patch), () => `check-${++serial}`) });
function storeFor(c = context()) { const store = createPrototypePlanStore(c.plans, { objectives: c.goals, approvalState: c.approvals.state, approvalPolicy, checkInPolicy: c.policy, checkInState: c.state, businessNow: () => c.now }); store.setContext(`${c.actor.role}:check-ins`, c.actor); return store; }
const signal = () => new AbortController().signal;
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };

test("UI12 configured active/completed dependencies override an obsolete absence-of-contribution grant", () => {
  for (const status of ["active", "completed"]) {
    const c = context(); c.goals.push({ ...c.goals[0], id: "parent-contributor", scope: "organization", status, aggregationMode: "children_only", aggregationConfiguration: { mode: "children_only", ownShareBps: 0, childShareBps: 10000, children: [{ goalId: "g", weightBps: 10000 }] } });
    assert.throws(() => append(c), /absence of ancestor contribution/);
  }
});

test("absolute increase/decrease/milestone measurements clamp previews and retain raw actual", () => {
  assert.equal(progress(8, definition), 80); assert.equal(progress(14, definition), 100); assert.equal(progress(-1, definition), 0);
  assert.equal(progress(11, { ...definition, type: "decrease", baseline: 20, target: 5 }), 60);
  assert.equal(progress(1, milestone), 100); assert.equal(progress(.5, milestone), null);
  for (const n of ["", " ", "0x10", "Infinity", "NaN", "1e20", "1,000"]) assert.equal(parseActual(n, definition), null);
  for (const n of ["-1e12", "+.5", "1.", "1E1"]) assert.notEqual(parseActual(n, definition), null);
  assert.equal(append(context(), 14).state.records[0].actual, 14);
});

test("evidence is trimmed/deduplicated, bounded and limited to safe HTTPS URLs", () => {
  for (const link of ["http://example.com", "javascript:alert(1)", "https://user:pass@example.com", "https://user@example.com", "https://example.com/a b", "https://example.com/\\evil", "https:/example.com", "https://example.com/" + "x".repeat(2048)]) assert.equal(safeEvidenceLink(link), false, link);
  const valid = validateForm("8", " done ", [" https://example.com ", "https://example.com"], definition); assert.equal(valid.error, null); assert.equal(valid.evidenceLinks.length, 1); assert.equal(valid.comment, "done");
  assert.ok(validateForm("8", "", [], definition).error); assert.ok(validateForm("8", "x".repeat(2001), [], definition).error);
  assert.ok(validateForm("8", "", Array.from({ length: 6 }, (_, i) => `https://example.com/${i}`), definition).error);
  assert.ok(validateForm("8", " ", ["https://example.com"], definition, true).error);
});

test("strict payload contains all three versions and no owner/status/progress/clock overrides", () => {
  const c = context(), request = checkInRequest("g/x", "k/x", input(c), definition);
  assert.equal(request.path, "/objectives/g%2Fx/key-results/k%2Fx/check-ins");
  assert.deepEqual(Object.keys(request.body).sort(), ["actual", "comment", "evidenceLinks", "expectedApprovalRevision", "expectedCheckInRevision", "expectedVersion"]);
  for (const patch of [{ actual: "8" }, { progress: 80 }, { ownerId: "other" }, { actorId: "self" }, { status: "accepted" }, { businessDate: "2027-03-15" }, { expectedVersion: 0 }, { expectedApprovalRevision: -1 }, { expectedCheckInRevision: .5 }, { correctsId: "" }]) assert.throws(() => appendCheckIn(c, "g", "k", input(c, 8, patch), () => "new"));
});

test("new pending check-in atomically updates KR and equal-mean Goal reported values only", () => {
  const c = context(), next = append(c);
  assert.equal(c.state.records.length, 0); assert.equal(c.goals[0].keyResults[0].reportedActual, null);
  assert.equal(next.result.krReportedProgress, 80); assert.equal(next.result.reportedProgress, 40); assert.equal(next.result.record.status, "pending");
  assert.equal(next.goals[0].status, "active"); assert.equal(next.goals[0].version, 1); assert.equal(next.goals[0].workflow.revision, 3); assert.equal(next.goals[0].checkInRevision, 1);
  assert.equal(next.goals[0].verifiedProgress, null); assert.equal(next.goals[0].keyResults[0].verifiedActual, null); assert.equal(next.goals[0].keyResults[0].hasCheckIns, true);
  assert.equal(next.state.records[0].actorEmployeeId, "emp_a"); assert.equal(next.state.records[0].ownerId, "emp_a");
});

test("reported mean is unrounded and milestone submits only zero or one", () => {
  const fractional = context({}, { ...goal, keyResults: [{ ...definition, target: 3 }, milestone] });
  assert.equal(append(fractional, 1).result.reportedProgress, (1 / 3) * 100 / 2);
  const c = context(); c.goals[0].keyResults[0].target = 3;
  // Definition changes require matching approval proof, not merely a version label.
  assert.throws(() => append(c, 1));
  const next = append(context(), 1, { evidenceLinks: [], comment: "" }, "m"); assert.equal(next.result.reportedProgress, 50);
  assert.throws(() => append(context(), .5, { evidenceLinks: [] }, "m"));
  const third = { ...definition, id: "third", evidenceRequired: false };
  const a = context(); a.goals[0].keyResults.push(third); assert.equal(checkInWorkspace(a).goals[0].keyResults.some(k => k.canCheckIn), false);
});

test("correction appends and references the latest record without changing old data or decisions", () => {
  let c = append(context(), 6); c.state.records[0].status = "accepted"; c.state.records[0].decision = { actorId: "verifier", at: "2027-03-15T08:30:00Z", reason: "Accepted evidence" };
  c.goals[0].verifiedProgress = 30; c.goals[0].keyResults[0].verifiedActual = 6; c.goals[0].keyResults[0].verifiedProgress = 60;
  c = append(c, 8); const before = structuredClone(c.state.records), last = c.state.records.at(-1);
  const next = append(c, 7, { correctsId: last.id, comment: " One API needs correction " });
  assert.equal(JSON.stringify(next.state.records.slice(0, 2)), JSON.stringify(before)); assert.equal(next.result.record.correctsId, last.id); assert.equal(next.result.record.comment, "One API needs correction");
  assert.equal(next.result.reportedProgress, 35); assert.equal(next.goals[0].verifiedProgress, 30); assert.equal(next.goals[0].keyResults[0].verifiedActual, 6); assert.equal(next.state.records[0].decision.reason, "Accepted evidence");
});

test("latest means submission sequence regardless of status, never decision timestamp", () => {
  let c = append(context(), 6); c.state.records[0].status = "accepted"; c = append(c, 8); c.state.records[1].status = "rejected";
  const next = append(c, 7, { correctsId: c.state.records[1].id, comment: "Correct rejected latest" }); assert.equal(next.result.record.sequence, 3);
  assert.throws(() => append(c, 7, { correctsId: c.state.records[0].id, comment: "Old record" }), e => e.code === "STALE_CORRECTION");
  assert.throws(() => append(c, 7, { correctsId: c.state.records[1].id, comment: " " }));
});

test("all three stale counters reject independently without appending", () => {
  const c = context();
  for (const patch of [{ expectedVersion: 2 }, { expectedApprovalRevision: 2 }, { expectedCheckInRevision: 1 }]) assert.throws(() => append(c, 8, patch), e => e.code === "STALE_REVISION");
  assert.equal(c.state.records.length, 0);
});

test("business dates use Asia/Colombo and inclusive Plan plus grace windows", () => {
  assert.equal(businessDate(new Date("2027-01-01T18:29:59Z")), "2027-01-01"); assert.equal(businessDate(new Date("2027-01-01T18:30:00Z")), "2027-01-02");
  for (const date of ["2027-01-01T00:00:00Z", "2027-03-31T00:00:00Z", "2027-04-02T00:00:00Z"]) assert.equal(withinWindow(plan, new Date(date)), true);
  for (const date of ["2026-12-31T00:00:00Z", "2027-04-03T00:00:00Z"]) assert.equal(withinWindow(plan, new Date(date)), false);
  for (const patch of [{ graceDays: null }, { graceDays: -1 }, { graceDays: 366 }, { startDate: "2027-02-30" }]) assert.equal(withinWindow({ ...plan, ...patch }, new Date("2027-03-15")), false);
});

test("inactive, unapproved, stale approved content, date and aggregation dependencies block writes", () => {
  for (const patch of [{ status: "draft" }, { status: "completed" }, { status: "cancelled" }, { approval: "pending" }, { version: 2 }, { title: "Changed content" }, { aggregationMode: "blended" }]) { const c = context(); Object.assign(c.goals[0], patch); assert.throws(() => append(c)); }
  for (const status of ["draft", "closed", "archived"]) { const c = context(); c.plans = [{ ...plan, status }]; assert.throws(() => append(c)); }
  const absent = context(); absent.approvals = { ...absent.approvals, state: { records: [], events: [] } }; assert.throws(() => append(absent));
  const contribution = context(); contribution.policy.ownProgressOnlyGoalIds = []; assert.throws(() => append(contribution));
  assert.throws(() => append(context({ now: new Date("2026-12-08T00:00:00Z") })));
});

test("unknown, partial, invalid or misordered history cannot enable writes or fabricate pending counts", () => {
  for (const patch of [{ knownCheckInHistory: undefined }, { checkInRevision: undefined }, { checkInRevision: 1 }, { keyResults: undefined }]) {
    const c = context(); Object.assign(c.goals[0], patch); const w = checkInWorkspace(c); assert.equal(w.goals[0].keyResults?.some(k => k.canCheckIn) ?? false, false); assert.throws(() => append(c));
  }
  const c = append(context()); c.state.records[0].sequence = 2; assert.equal(checkInWorkspace(c).goals[0].keyResults[0].history, null);
  const bad = context(); bad.goals[0].keyResults[0].target = 0; const w = checkInWorkspace(bad); assert.equal(w.goals[0].keyResults[0].canCheckIn, false); assert.equal(w.goals[0].keyResults[0].history, null);
});

test("only personally owned or explicit delegated Goals are visible; delegation never expands My Goals", async () => {
  const c = context({ actor: delegate }), w = checkInWorkspace(c); assert.equal(w.goals.length, 1); assert.equal(w.goals[0].keyResults[0].canCheckIn, true);
  const next = append(c); assert.equal(next.state.records[0].ownerId, "emp_a"); assert.equal(next.state.records[0].actorEmployeeId, "emp_delegate");
  const store = storeFor(c); const personal = await store.myGoalsAdapterForContext().list({ search: "", planId: "", status: "all", page: 1, limit: 6 }, signal()); assert.equal(personal.summary.total, 0);
  const details = await store.detailAdapterForContext(undefined, true).get("g", signal()); assert.equal(details.access.addKR, false);
  const denied = context({ actor: { ...delegate, employee: { ...delegate.employee, id: "unrelated" } } }); assert.equal(checkInWorkspace(denied).goals.length, 0); assert.throws(() => append(denied), e => e.code === "UNAVAILABLE");
});

test("history/evidence and detail permissions are independent and redact private records", async () => {
  const c = append(context()); c.actor = delegate; c.policy.grants = [{ employeeId: "emp_delegate", goalId: "g", readHistory: false, write: true, viewDetails: false }];
  const w = checkInWorkspace(c); assert.equal(w.goals[0].keyResults[0].history, null); assert.equal(w.goals[0].checkInRevision, null); assert.equal(w.goals[0].canViewDetails, false);
  assert.doesNotMatch(JSON.stringify(w), /example.com|owner-user|actorUserId/); assert.throws(() => append(c));
  await assert.rejects(storeFor(c).detailAdapterForContext(undefined, true).get("g", signal()));
});

test("response copies cannot mutate shared history and internal actor/decision IDs stay private", async () => {
  const store = storeFor(append(context())), adapter = store.checkInAdapterForContext(); const w = await adapter.list(signal());
  assert.doesNotMatch(JSON.stringify(w), /actorUserId|actorEmployeeId|owner-user/);
  w.goals[0].keyResults[0].history[0].actual = 999; w.goals[0].title = "tampered";
  const again = await adapter.list(signal()); assert.equal(again.goals[0].title, "Reliable APIs"); assert.equal(again.goals[0].keyResults[0].history[0].actual, 8);
});

test("shared adapter updates UI 01/04/06/08/09 sources and permanently locks definitions", async () => {
  const c = context(), store = storeFor(c), adapter = store.checkInAdapterForContext(); let notifications = 0; store.subscribe(() => notifications++);
  const result = await adapter.submit("g", "k", input(c)); assert.equal(notifications, 1); assert.equal(result.reportedProgress, 40);
  const rows = store.getObjectives(); assert.equal(rows[0].reportedProgress, 40); assert.equal(rows[0].verifiedProgress, null); assert.equal(rows[0].workflow.revision, 3);
  const detail = await store.detailAdapterForContext(undefined, true).get("g", signal()); assert.equal(detail.keyResults[0].hasCheckIns, true); assert.equal(detail.keyResults[0].canEdit, false);
  const personal = await store.myGoalsAdapterForContext().list({ search: "", planId: "", status: "all", page: 1, limit: 6 }, signal()); assert.equal(personal.goals[0].reportedProgress, 40);
  const approvals = await store.approvalAdapterForContext().list(signal()); assert.equal(approvals.submissions[0].status, "approved"); assert.equal(approvals.submissions[0].snapshot.keyResults[0].target, 10);
});

test("concurrent writes cannot reuse a Goal check-in revision and listener failure preserves success", async () => {
  const c = context(), store = storeFor(c), adapter = store.checkInAdapterForContext(); store.subscribe(() => { throw Error("refresh listener failed"); });
  const results = await Promise.allSettled([adapter.submit("g", "k", input(c)), adapter.submit("g", "m", input(c, 1, { evidenceLinks: [] }))]);
  assert.equal(results.filter(r => r.status === "fulfilled").length, 1); assert.equal((await adapter.list(signal())).goals[0].checkInRevision, 1);
});

test("old sessions and aborted reads reject and identity reset removes check-in mutations", async () => {
  const c = context(), store = storeFor(c), adapter = store.checkInAdapterForContext(); await adapter.submit("g", "k", input(c)); store.setContext("employee:new", { ...owner, id: "new-user" });
  await assert.rejects(adapter.list(signal())); await assert.rejects(adapter.submit("g", "k", input(c)));
  assert.equal((await store.checkInAdapterForContext().list(signal())).goals[0].checkInRevision, 0);
  const controller = new AbortController(); controller.abort(); await assert.rejects(store.checkInAdapterForContext().list(controller.signal));
});

test("UI 05 drafts with no KRs remain readable when history permission or workflow eligibility is unavailable", async () => {
  const store = createPrototypePlanStore(); store.setContext("employee:new-draft", { id: "account", role: "employee", email: "owner@example.test" });
  const created = await store.objectiveCreateAdapter.create({ mode: "propose", planId: "demo-plan", scope: "individual", title: "New empty draft", description: "", standaloneReason: "Own development" });
  const w = await store.checkInAdapterForContext().list(signal()); assert.equal(w.goals.length, 1); assert.equal(w.goals[0].id, created.id); assert.equal(w.goals[0].keyResults.length, 0); assert.equal(w.goals[0].checkInRevision, null);
});

test("complete dataset caps reject excessive Goals and total history before partial projection", () => {
  const c = context(); c.goals = Array.from({ length: 2001 }, (_, i) => ({ ...c.goals[0], id: `g${i}` })); assert.throws(() => checkInWorkspace(c), e => e.code === "SIZE_LIMIT");
  const many = context(); many.state.records = Array.from({ length: 10001 }, (_, i) => ({ goalId: "g", krId: "k", id: `r${i}` })); assert.throws(() => checkInWorkspace(many), e => e.code === "SIZE_LIMIT");
});

test("workspace and receipt validators reject another identity, duplicates, partial history and malformed saves", () => {
  const c = context(), w = checkInWorkspace(c), next = append(c);
  assert.throws(() => verifyCheckIns(w, "other"));
  for (const change of [x => x.goals.push(x.goals[0]), x => x.goals[0].checkInRevision = 1, x => x.goals[0].keyResults[0].history = null]) { const value = structuredClone(w); change(value); assert.throws(() => verifyCheckIns(value, "emp_a")); }
  assert.equal(validResult(next.result, w.goals[0], w.goals[0].keyResults[0], input(c)), true);
  for (const patch of [{ checkInRevision: 0 }, { krReportedProgress: 42 }, { simulated: "yes" }, { record: { ...next.result.record, status: "accepted" } }]) assert.equal(validResult({ ...next.result, ...patch }, w.goals[0], w.goals[0].keyResults[0], input(c)), false);
});


function mount(filename, props, exported = "default") {
  const state = [], refs = [], effects = [], events = new Map();
  let si = 0, ri = 0, ei = 0, pending = [], tree, updates = 0, confirm = true, confirmations = 0, restored = 0;
  class Element { closest() { return { href: "http://localhost/elsewhere", target: "", hasAttribute: () => false }; } }
  const hooks = {
    useId: () => "details-test",
    useState(initial) { const i = si++; if (!(i in state)) state[i] = typeof initial === "function" ? initial() : initial; return [state[i], next => { updates++; state[i] = typeof next === "function" ? next(state[i]) : next; }]; },
    useRef(initial) { const i = ri++; if (!(i in refs)) refs[i] = { current: initial }; return refs[i]; },
    useEffect(callback, deps) { const i = ei++; if (!effects[i] || deps.some((value, j) => value !== effects[i].deps[j])) pending.push(() => { effects[i]?.cleanup?.(); effects[i] = { deps, cleanup: callback() }; }); },
  };
  const load = modules({ react: hooks, Element,
    window: { location: { href: "http://localhost/details" }, history: { state: {}, pushState() { restored++; }, back() {} }, confirm() { confirmations++; return confirm; }, addEventListener: (name, cb) => events.set(name, cb), removeEventListener: name => events.delete(name) },
    document: { addEventListener: (name, cb) => events.set(name, cb), removeEventListener: name => events.delete(name) },
  });
  const Component = load(filename)[exported];
  const app = {
    render(next = {}) { props = { ...props, ...next }; si = ri = ei = 0; tree = Component(props); const callbacks = pending; pending = []; callbacks.forEach(cb => cb()); return app; },
    async settle() { await new Promise(resolve => setImmediate(resolve)); return app.render(); },
    find(predicate) {
      function walk(node) { if (!React.isValidElement(node)) return; if (predicate(node)) return node; for (const child of React.Children.toArray(node.props.children)) { const found = walk(child); if (found) return found; } }
      const found = walk(tree); assert.ok(found, "Expected element was not found"); return found;
    },
    fill(name, value) { app.find(node => node.props.name === name).props.onChange({ target: { value, checked: value } }); return app.render(); },
    html: () => renderToStaticMarkup(tree),
    submit() { const promise = app.find(node => node.type === "form").props.onSubmit({ preventDefault() {}, currentTarget: { querySelector: () => ({ focus() {} }) } }); app.render(); return promise; },
    button(text) { return app.find(node => node.type === "button" && node.props.children === text); },
    unmount() { effects.forEach(effect => effect.cleanup?.()); },
    confirm(value) { confirm = value; },
    event(name) { let prevented = false; events.get(name)?.({ button: 0, target: new Element(), preventDefault() { prevented = true; }, stopImmediatePropagation() { prevented = true; } }); return prevented; },
    get tree() { return tree; }, get updates() { return updates; }, get confirmations() { return confirmations; }, get restored() { return restored; },
  };
  return app.render();
}

function hooksDriver(run, imports = {}) {
  const state = [], refs = [], effects = []; let si = 0, ri = 0, ei = 0, pending = [], result, updates = 0;
  const hooks = { useId: () => "approval-test", useState(initial) { const i = si++; if (!(i in state)) state[i] = typeof initial === "function" ? initial() : initial; return [state[i], next => { updates++; state[i] = typeof next === "function" ? next(state[i]) : next; }]; },
    useRef(initial) { const i = ri++; if (!(i in refs)) refs[i] = { current: initial }; return refs[i]; },
    useEffect(cb, deps) { const i = ei++; if (!effects[i] || deps.some((v, j) => v !== effects[i].deps[j])) pending.push(() => { effects[i]?.cleanup?.(); effects[i] = { deps, cleanup: cb() }; }); } };
  const m = modules({ react: hooks, imports });
  return { render() { si = ri = ei = 0; result = run(m); const queue = pending; pending = []; queue.forEach(cb => cb()); return result; }, async settle() { await new Promise(r => setImmediate(r)); return this.render(); }, unmount() { effects.forEach(e => e.cleanup?.()); }, get result() { return result; }, get updates() { return updates; } };
}

function formProps(patch = {}) {
  const c = context(), w = checkInWorkspace(c), store = storeFor(c);
  return { goal: w.goals[0], kr: w.goals[0].keyResults[0], adapter: store.checkInAdapterForContext(), stale: false, isCurrent: () => true, onSaved() {}, onCancel() {}, ...patch };
}
const form = patch => mount("check-in-form.tsx", formProps(patch));
function validForm(patch) { return form(patch).fill("actual", "8").fill("comment", "Achievement").fill("evidenceLinks", "https://example.com/report"); }

test("form validates evidence and correction reason without calling submit, then preserves confirmed rejection inputs", async () => {
  let writes = 0; const app = form({ adapter: { async submit() { writes++; throw { confirmedRejected: true, code: "INVALID_INPUT" }; } } });
  app.fill("actual", "8"); await app.submit(); app.render(); assert.match(app.html(), /Evidence is required/); assert.equal(writes, 0);
  app.fill("evidenceLinks", "http://example.com"); await app.submit(); app.render(); assert.match(app.html(), /valid HTTPS/); assert.equal(writes, 0);
  app.fill("evidenceLinks", "https://example.com/report"); await app.submit(); app.render(); assert.equal(writes, 1); assert.match(app.html(), /inputs are preserved/); assert.equal(app.find(n => n.props.name === "actual").props.value, "8");
  app.fill("comment", "Clarified"); await app.submit(); assert.equal(writes, 2); app.unmount();
});

test("correction form shows its referenced previous measurement and requires a reason", async () => {
  const c = append(context()), w = checkInWorkspace(c); let writes = 0;
  const app = form({ goal: w.goals[0], kr: w.goals[0].keyResults[0], correctsId: c.state.records[0].id, adapter: { async submit() { writes++; } } });
  assert.match(app.html(), /Correcting record #1: 8 APIs/); assert.match(app.html(), /original record and decision will be preserved/);
  app.fill("evidenceLinks", "https://example.com/report"); await app.submit(); app.render(); assert.equal(writes, 0); assert.match(app.html(), /Explain the correction/); app.unmount();
});

test("form locks duplicate clicks and sends an absolute actual plus the three captured counters", async () => {
  const pending = deferred(), c = context(); let writes = 0, payload;
  const app = validForm({ adapter: { submit(id, kid, input) { writes++; payload = input; return pending.promise; } } });
  const saving = app.submit(); await app.submit(); assert.equal(writes, 1); assert.equal(payload.actual, 8); assert.equal(payload.expectedApprovalRevision, 3); assert.equal(payload.expectedCheckInRevision, 0);
  assert.equal(Object.keys(payload).some(k => ["ownerId", "actorId", "status", "progress"].includes(k)), false);
  pending.resolve(append(c).result); await saving; app.render(); assert.match(app.html(), /Check-in saved/); app.unmount();
});

test("uncertain writes and malformed receipts block retry while stale errors preserve captured inputs", async () => {
  for (const receipt of [undefined, { record: {} }]) {
    let writes = 0; const app = validForm({ adapter: { async submit() { writes++; if (!receipt) throw Error("lost connection"); return receipt; } } });
    await app.submit(); app.render(); assert.match(app.html(), /outcome is uncertain/); await app.submit(); assert.equal(writes, 1); assert.equal(app.button("Submit for verification").props.disabled, true); app.unmount();
  }
  const app = validForm({ adapter: { async submit() { throw { confirmedRejected: true, code: "STALE_REVISION" }; } } }); await app.submit(); app.render(); assert.equal(app.find(n => n.props.name === "actual").props.value, "8"); assert.equal(app.button("Submit for verification").props.disabled, true); app.unmount();
});

test("known successful save with failed refresh retries only refresh and never repeats the write", async () => {
  let writes = 0, refreshes = 0; const result = append(context()).result;
  const app = validForm({ adapter: { async submit() { writes++; return result; } }, onSaved() { if (++refreshes === 1) throw Error("refresh failed"); } });
  await app.submit(); app.render(); assert.match(app.html(), /Check-in saved/); assert.match(app.html(), /Refresh failed/);
  await app.button("Refresh saved check-in").props.onClick(); app.render(); assert.equal(writes, 1); assert.equal(refreshes, 2); app.unmount();
});

test("late writes cannot invoke saved callback after unmount or a changed session", async () => {
  for (const unmount of [true, false]) {
    const pending = deferred(); let current = true, saves = 0;
    const app = validForm({ adapter: { submit: () => pending.promise }, isCurrent: () => current, onSaved() { saves++; } }); const writing = app.submit();
    if (unmount) app.unmount(); else current = false; const before = app.updates;
    pending.resolve(append(context()).result); await writing; assert.equal(saves, 0); assert.equal(app.updates, before); if (!unmount) app.unmount();
  }
});

test("dirty cancellation, links and unload protect check-in input; stale route context freezes the form", async () => {
  let cancels = 0; const app = validForm({ onCancel() { cancels++; } }); app.confirm(false);
  app.button("Cancel").props.onClick(); assert.equal(cancels, 0); assert.equal(app.event("beforeunload"), true); assert.equal(app.event("click"), true);
  app.render({ stale: true }); assert.equal(app.button("Submit for verification").props.disabled, true); assert.equal(app.find(n => n.props.name === "actual").props.value, "8");
  app.confirm(true); app.button("Reload Goal").props.onClick(); assert.equal(cancels, 1); app.unmount();
});

test("milestone form uses a binary select and preview leaves verified progress unchanged", () => {
  const w = checkInWorkspace(context()); const app = form({ goal: w.goals[0], kr: { ...w.goals[0].keyResults[1], verifiedProgress: 60 } }).fill("actual", "1");
  assert.equal(app.find(n => n.props.name === "actual").type, "select"); assert.match(app.html(), /Reported KR preview: 100%/); assert.match(app.html(), /Verified: 60% \(unchanged\)/); app.unmount();
});

test("read hook clears stale data and rejects malformed, wrong-identity and late responses", async () => {
  const data = checkInWorkspace(context()), wait = deferred(); let props = { adapter: { list: () => wait.promise }, employeeId: "emp_a", revision: 0 };
  const app = hooksDriver(m => m("use-check-ins.ts").useCheckIns(props.adapter, props.employeeId, props.revision)); app.render();
  props = { adapter: { async list() { return { self: { id: "new", name: "New" }, goals: [] }; } }, employeeId: "new", revision: 0 }; app.render(); await app.settle();
  wait.resolve(data); await app.settle(); assert.equal(app.result.data.self.id, "new");
  props = { ...props, adapter: { async list() { return data; } } }; app.render(); assert.equal(app.result.data, undefined); await app.settle(); assert.ok(app.result.error); app.unmount();
});

test("workspace filters title or owner by Plan ID while keeping complete summary counts", () => {
  const c = append(context()), data = checkInWorkspace(c), controller = { data, loading: false, retry() {} };
  const app = hooksDriver(m => m("manual-check-ins.tsx").CheckInWorkspace({ adapter: {}, employeeId: "emp_a", identityKey: "a" }), { "./use-check-ins": { useCheckIns: () => controller } });
  function find(node, predicate) { if (!React.isValidElement(node)) return; if (predicate(node)) return node; for (const child of React.Children.toArray(node.props.children)) { const result = find(child, predicate); if (result) return result; } }
  let tree = app.render(); find(tree, n => n.props.name === "checkInSearch").props.onChange({ target: { value: "Employee A" } }); tree = app.render(); assert.match(renderToStaticMarkup(tree), /Reliable APIs/);
  find(tree, n => n.props.name === "checkInSearch").props.onChange({ target: { value: "no match" } }); tree = app.render(); const html = renderToStaticMarkup(tree); assert.match(html, /No matching Goals/); assert.match(html, /Visible pending check-ins<\/small><strong>1<\/strong>/); app.unmount();
});

test("preselection never falls back to another Goal/KR and captures the exact form versions", () => {
  let data = checkInWorkspace(context()); const controller = { get data() { return data; }, loading: false, retry() {} };
  const app = hooksDriver(m => m("manual-check-ins.tsx").CheckInWorkspace({ adapter: {}, employeeId: "emp_a", identityKey: "a", selection: { goalId: "g", krId: "k" } }), { "./use-check-ins": { useCheckIns: () => controller } });
  app.render(); const first = app.render(); assert.equal(first.props.goal.checkInRevision, 0);
  data = checkInWorkspace(append(context())); const next = app.render(); assert.equal(next.props.goal.checkInRevision, 0); assert.equal(next.props.stale, true); app.unmount();
  const denied = hooksDriver(m => m("manual-check-ins.tsx").CheckInWorkspace({ adapter: {}, employeeId: "emp_a", identityKey: "a", selection: { goalId: "hidden", krId: "k" } }), { "./use-check-ins": { useCheckIns: () => controller } });
  assert.match(renderToStaticMarkup(denied.render()), /No alternative record was selected/); denied.unmount();
});
