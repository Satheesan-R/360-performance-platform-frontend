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
      exports, structuredClone, AbortController, URLSearchParams, URL, crypto: { randomUUID }, ...overrides,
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
const { approvalWorkspace, mutateApproval } = load("prototype-approvals.ts");
const { decisionError, mutationRequest, verifyWorkspace } = load("approval-validation.ts");
const signal = () => new AbortController().signal;
const owner = { id: "owner-user", role: "employee", employee: { id: "emp_a", label: "Employee A", departmentIds: ["dep_eng"], teamIds: ["team_backend"] } };
const reviewer = { id: "reviewer-user", role: "tech_lead", employee: { id: "emp_lead", label: "Reviewer", departmentIds: ["dep_eng"], teamIds: ["team_backend"] } };
const policy = { eligibleOwnerIds: ["emp_a"], approvers: { emp_a: { id: "emp_lead", name: "Reviewer", eligible: true, actorId: "reviewer-user" } } };
const plan = { id: "p", title: "Delivery Plan", description: "Delivery", status: "active", canViewDetails: true, approvalRequired: true, version: 1, visibleObjectives: 1, startDate: "2027-01-01", endDate: "2027-12-31", graceDays: 0 };
const kr = { id: "k", title: "Reduce defects", type: "decrease", baseline: 20, target: 5, unit: "defects", evidenceRequired: true, hasCheckIns: false, canEdit: true, reportedActual: null, verifiedActual: null, reportedProgress: 0, verifiedProgress: null };
const goal = { id: "g", title: "Reliable APIs", description: "Exact submitted description", planId: "p", planTitle: "Delivery Plan", scope: "individual", ownerId: "emp_a", ownerName: "Employee A", status: "draft", approval: "not_submitted", version: 1, aggregationMode: "own_key_results", parentId: null, departmentId: null, teamId: null, standaloneReason: "Independent priority", keyResults: [kr], definitionAccess: true, canViewDetails: true, reportedProgress: 0, verifiedProgress: null, workflow: { revision: 0, currentSubmissionId: null } };
const context = patch => ({ goals: structuredClone([goal]), plans: structuredClone([plan]), state: { records: [], events: [] }, actor: structuredClone(owner), policy: structuredClone(policy), ...patch });
let serial = 0;
function act(c, action, input = {}) { const g = c.goals[0]; return { ...c, ...mutateApproval(c, g.id, action, { expectedVersion: g.version, expectedApprovalRevision: g.workflow.revision, ...(action === "withdraw" || action === "decide" ? { submissionId: g.workflow.currentSubmissionId } : {}), ...input }, () => `s${++serial}`, "2027-03-15T10:00:00Z") }; }
const pending = patch => act(context(patch), "submit");
const decided = (decision = "approve", reason = "") => act({ ...pending(), actor: reviewer }, "decide", { decision, reason, confirmed: true });
function storeFor(c = context()) { const store = createPrototypePlanStore(c.plans, { objectives: c.goals, approvalPolicy: c.policy, approvalState: c.state }); store.setContext(`${c.actor.role}:test`, c.actor); return store; }
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };

test("submission captures an immutable exact definition, leaves content version and progress unchanged", () => {
  const c = context(), next = act(c, "submit"), s = next.state.records[0];
  assert.equal(c.state.records.length, 0); assert.equal(c.goals[0].approval, "not_submitted");
  assert.equal(next.goals[0].version, 1); assert.equal(next.goals[0].workflow.revision, 1); assert.equal(next.goals[0].status, "draft");
  assert.deepEqual(s.snapshot.keyResults.map(k => Object.keys(k).sort()), [["baseline", "evidenceRequired", "target", "title", "type", "unit"]]);
  next.goals[0].title = "Changed live title"; next.goals[0].keyResults[0].target = 2;
  assert.equal(s.snapshot.title, "Reliable APIs"); assert.equal(s.snapshot.keyResults[0].target, 5);
  assert.equal(next.goals[0].reportedProgress, 0); assert.equal(next.goals[0].verifiedProgress, null);
});

test("only the assigned independent approver can decide, including submitting User isolation", () => {
  const c = pending(), input = { decision: "approve", reason: "", confirmed: true };
  assert.throws(() => act(c, "decide", input));
  for (const actor of [{ ...reviewer, id: owner.id }, { ...reviewer, employee: { ...reviewer.employee, id: "peer" } }, { ...owner, role: "hr" }]) assert.throws(() => act({ ...c, actor }, "decide", input));
  assert.equal(act({ ...c, actor: reviewer }, "decide", input).goals[0].approval, "approved");
});

test("changes and rejection need trimmed reasons and exact-version confirmation", () => {
  const c = { ...pending(), actor: reviewer }, s = approvalWorkspace(c).submissions[0];
  for (const decision of ["request_changes", "reject"]) {
    assert.ok(decisionError(s, "emp_lead", decision, "  ", true));
    assert.throws(() => act(c, "decide", { decision, reason: " ", confirmed: true }));
    assert.equal(act(c, "decide", { decision, reason: " Clarify target ", confirmed: true }).state.events[0].reason, "Clarify target");
  }
  for (const patch of [{ confirmed: false }, { reason: "x".repeat(1001) }, { decision: "other" }]) assert.throws(() => act(c, "decide", { decision: "approve", reason: "", confirmed: true, ...patch }));
});

test("strict requests route submissionId outside JSON and reject actor/status/snapshot injection", () => {
  const input = { expectedVersion: 2, expectedApprovalRevision: 3, submissionId: "s/x", decision: "approve", reason: "", confirmed: true };
  const request = mutationRequest("g/x", "decide", input);
  assert.equal(request.path, "/objectives/g%2Fx/approval/submissions/s%2Fx/decision"); assert.equal("submissionId" in request.body, false);
  for (const patch of [{ ownerId: "other" }, { snapshot: {} }, { status: "approved" }, { approverId: "self" }, { expectedVersion: 0 }, { expectedApprovalRevision: -1 }]) assert.throws(() => mutationRequest("g", "decide", { ...input, ...patch }));
});

test("stale version, workflow revision and noncurrent submission are independently rejected", () => {
  const c = { ...pending(), actor: reviewer };
  for (const patch of [{ expectedVersion: 2 }, { expectedApprovalRevision: 0 }, { submissionId: "other" }]) assert.throws(() => act(c, "decide", { decision: "approve", reason: "", confirmed: true, ...patch }));
  const done = act(c, "decide", { decision: "approve", reason: "", confirmed: true });
  assert.throws(() => act(done, "decide", { submissionId: c.goals[0].workflow.currentSubmissionId, decision: "approve", reason: "", confirmed: true }));
});

test("withdrawal is an owner-only terminal event, and unchanged resubmission gets a new ID", () => {
  const c = pending(), first = c.state.records[0];
  assert.throws(() => act({ ...c, actor: reviewer }, "withdraw"));
  const withdrawn = act(c, "withdraw"); assert.equal(withdrawn.goals[0].approval, "not_submitted");
  assert.equal(withdrawn.state.records[0], first); assert.equal(withdrawn.state.events[0].status, "withdrawn");
  const again = act(withdrawn, "submit"); assert.notEqual(again.state.records[1].id, first.id); assert.equal(again.goals[0].version, 1); assert.equal(again.goals[0].workflow.revision, 3);
});

test("changes-requested and rejected snapshots survive revisions and resubmission", () => {
  for (const decision of ["request_changes", "reject"]) {
    const c = decided(decision, "Clarify measurement"), old = JSON.stringify(c.state.records[0]);
    c.actor = owner; c.goals = c.goals.map(g => ({ ...g, title: "Revised Goal", version: 2, keyResults: [{ ...g.keyResults[0], target: 3 }] }));
    const next = act(c, "submit"); assert.equal(JSON.stringify(next.state.records[0]), old); assert.equal(next.state.records[1].snapshot.title, "Revised Goal");
    assert.equal(next.state.records[1].version, 2); assert.equal(approvalWorkspace(next).submissions.filter(s => s.status !== "pending").length, 1);
  }
});

test("approval keeps draft lifecycle and activation needs exact approved content plus active Plan", () => {
  const c = { ...decided(), actor: owner }; assert.equal(c.goals[0].status, "draft");
  assert.equal(approvalWorkspace(c).myGoals[0].canActivate, true);
  const active = act(c, "activate"); assert.equal(active.goals[0].status, "active"); assert.equal(active.goals[0].version, 1); assert.equal(active.goals[0].workflow.revision, 3);
  assert.equal(active.state.events.at(-1).status, "activated"); assert.equal(active.state.records.length, 1);
  for (const patch of [{ plans: [{ ...plan, status: "draft" }] }, { goals: [{ ...c.goals[0], version: 2 }] }, { goals: [{ ...c.goals[0], title: "Changed without version" }] }, { policy: { ...policy, activate: false } }]) assert.throws(() => act({ ...c, ...patch }, "activate"));
  assert.throws(() => act({ ...context(), goals: [{ ...goal, approval: "approved" }] }, "activate"));
});

test("UI 10 reported achievements retain exact approval proof without rewriting submitted definitions", () => {
  const { hasApprovedDefinition } = load("prototype-approvals.ts");
  const c = act({ ...decided(), actor: owner }, "activate"), snapshot = JSON.stringify(c.state.records[0]);
  assert.equal(hasApprovedDefinition(c, c.goals[0]), true);
  c.goals[0] = { ...c.goals[0], reportedProgress: 80, keyResults: [{ ...c.goals[0].keyResults[0], reportedActual: 8, reportedProgress: 80, hasCheckIns: true }] };
  assert.equal(hasApprovedDefinition(c, c.goals[0]), true); assert.equal(JSON.stringify(c.state.records[0]), snapshot);
  c.goals[0].keyResults[0].target = 1; assert.equal(hasApprovedDefinition(c, c.goals[0]), false);
});

test("closed/archived Plans, unknown or recorded history, invalid KRs and missing policy fail closed", () => {
  const cases = [{ plans: [{ ...plan, status: "closed" }] }, { plans: [{ ...plan, status: "archived" }] }, { plans: [{ ...plan, approvalRequired: false }] }, { policy: undefined },
    ...[undefined, [], [{ ...kr, hasCheckIns: null }], [{ ...kr, hasCheckIns: true }], [{ ...kr, target: 30 }]].map(keyResults => ({ goals: [{ ...goal, keyResults }] })),
    { goals: [{ ...goal, aggregationMode: "blended" }] }, { goals: [{ ...goal, workflow: undefined }] }, { goals: [{ ...goal, version: null }] }, { goals: [{ ...goal, standaloneReason: "" }] }];
  for (const patch of cases) { const c = context(patch); assert.equal(approvalWorkspace(c).myGoals[0].canSubmit, false); assert.throws(() => act(c, "submit")); }
});

test("stale approver eligibility removes actionable pending rows, without deleting owner history", () => {
  const c = pending(), unavailable = { eligibleOwnerIds: ["emp_a"], approvers: { emp_a: { id: "emp_lead", name: "Reviewer", eligible: false } } };
  assert.equal(approvalWorkspace({ ...c, actor: reviewer, policy: unavailable }).submissions.length, 0);
  assert.equal(approvalWorkspace({ ...c, policy: unavailable }).submissions.length, 1);
  assert.throws(() => act({ ...c, actor: reviewer, policy: unavailable }, "decide", { decision: "approve", reason: "", confirmed: true }));
});

test("snapshot parent context is reauthorized while underlying historical labels stay immutable", () => {
  const parent = { ...goal, id: "parent", title: "Confidential parent", scope: "team", ownerId: "emp_lead", parentId: null, standaloneReason: "Team priority" };
  const c = pending({ goals: [{ ...goal, parentId: "parent", standaloneReason: null }, parent] });
  assert.equal(approvalWorkspace(c).submissions[0].snapshot.alignmentLabel, "Parent unavailable");
  assert.equal(c.state.records[0].snapshot.alignmentLabel, "Confidential parent");
  assert.equal(approvalWorkspace({ ...c, actor: reviewer }).submissions[0].snapshot.alignmentLabel, "Confidential parent");
  assert.equal(JSON.stringify(approvalWorkspace(c)).includes('"parentId"'), false);
});

test("legacy pending/approved strings never fabricate snapshots, workflow counters or activation", () => {
  for (const approval of ["pending", "approved"]) {
    const w = approvalWorkspace(context({ goals: [{ ...goal, approval, workflow: undefined, version: null }] }));
    assert.equal(w.historyAvailable, false); assert.equal(w.submissions.length, 0); assert.equal(w.myGoals[0].approvalRevision, null); assert.equal(w.myGoals[0].canActivate, false);
  }
});

test("complete authorized population enforces cap, uniform hidden/missing access and private fields", () => {
  const c = context({ goals: Array.from({ length: 2001 }, (_, i) => ({ ...goal, id: `g${i}` })) });
  assert.throws(() => approvalWorkspace(c), e => e.code === "SIZE_LIMIT");
  const hidden = context({ plans: [{ ...plan, canViewDetails: false }] }); assert.equal(approvalWorkspace(hidden).myGoals.length, 0);
  assert.throws(() => act(hidden, "submit"), e => e.code === "UNAVAILABLE");
  const peer = context({ actor: { ...reviewer, employee: { ...reviewer.employee, id: "peer" } } }); assert.equal(approvalWorkspace(peer).myGoals.length, 0);
  assert.equal(JSON.stringify(approvalWorkspace(pending())).includes("submittedByActorId"), false);
});

test("shared adapter publishes pending locks and workflow state to UI 01–08 projections", async () => {
  const store = storeFor(), adapter = store.approvalAdapterForContext(); let notified = 0; store.subscribe(() => { notified++; });
  await adapter.mutate("g", "submit", { expectedVersion: 1, expectedApprovalRevision: 0 });
  assert.equal(notified, 1); assert.equal((await store.myGoalsAdapterForContext().list({ search: "", planId: "", status: "all", page: 1, limit: 6 }, signal())).summary.pendingApproval, 1);
  const detail = await store.detailAdapterForContext(undefined, true).get("g", signal()); assert.equal(detail.access.addKR, false); assert.equal(detail.keyResults[0].canEdit, false);
  await assert.rejects(store.detailAdapterForContext(undefined, true).edit("g", "k", { title: kr.title, type: kr.type, baseline: 20, target: 3, unit: "defects", evidenceRequired: true, expectedVersion: 1 }));
  const s = (await adapter.list(signal())).submissions[0]; await adapter.mutate("g", "withdraw", { expectedVersion: 1, expectedApprovalRevision: 1, submissionId: s.id });
  const revised = await store.detailAdapterForContext(undefined, true).edit("g", "k", { title: "Revised defects", type: "decrease", baseline: 20, target: 3, unit: "defects", evidenceRequired: true, expectedVersion: 1 }); assert.equal(revised.version, 2);
  await adapter.mutate("g", "submit", { expectedVersion: 2, expectedApprovalRevision: 2 });
  const w = await adapter.list(signal()); assert.equal(w.submissions.length, 2); assert.equal(w.submissions[0].snapshot.keyResults[0].target, 5); assert.equal(w.submissions[1].snapshot.keyResults[0].target, 3);
});

test("adapter writes are single-commit under stale races and subscriber refresh failure", async () => {
  const store = storeFor(), adapter = store.approvalAdapterForContext(); store.subscribe(() => { throw Error("Subscriber failed"); });
  const results = await Promise.allSettled([1, 2].map(() => adapter.mutate("g", "submit", { expectedVersion: 1, expectedApprovalRevision: 0 })));
  assert.equal(results.filter(r => r.status === "fulfilled").length, 1); assert.equal((await adapter.list(signal())).submissions.length, 1);
});

test("session changes clear all workflow mutations and old adapters cannot read or write", async () => {
  const store = storeFor(), adapter = store.approvalAdapterForContext(); await adapter.mutate("g", "submit", { expectedVersion: 1, expectedApprovalRevision: 0 });
  store.setContext("employee:b", { ...owner, id: "another-user" });
  await assert.rejects(adapter.list(signal())); await assert.rejects(adapter.mutate("g", "submit", { expectedVersion: 1, expectedApprovalRevision: 0 }));
  assert.equal((await store.approvalAdapterForContext().list(signal())).submissions.length, 0);
  const c = new AbortController(); c.abort(); await assert.rejects(store.approvalAdapterForContext().list(c.signal));
});

test("workspace validator rejects foreign identities, duplicates, malformed snapshots and dishonest capabilities", () => {
  const w = approvalWorkspace({ ...pending(), actor: reviewer });
  assert.throws(() => verifyWorkspace(w, "other"));
  for (const change of [x => x.submissions.push(x.submissions[0]), x => x.submissions[0].ownerId = "emp_lead", x => x.submissions[0].snapshot.keyResults[0].target = 30, x => x.submissions[0].status = "approved", x => x.submissions[0].approvalRevision = -1]) { const x = structuredClone(w); change(x); assert.throws(() => verifyWorkspace(x, "emp_lead")); }
});

function hooksDriver(run, imports = {}) {
  const state = [], refs = [], effects = []; let si = 0, ri = 0, ei = 0, pending = [], result, updates = 0;
  const hooks = { useId: () => "approval-test", useState(initial) { const i = si++; if (!(i in state)) state[i] = typeof initial === "function" ? initial() : initial; return [state[i], next => { updates++; state[i] = typeof next === "function" ? next(state[i]) : next; }]; },
    useRef(initial) { const i = ri++; if (!(i in refs)) refs[i] = { current: initial }; return refs[i]; },
    useEffect(cb, deps) { const i = ei++; if (!effects[i] || deps.some((v, j) => v !== effects[i].deps[j])) pending.push(() => { effects[i]?.cleanup?.(); effects[i] = { deps, cleanup: cb() }; }); } };
  const m = modules({ react: hooks, imports });
  return { render() { si = ri = ei = 0; result = run(m); const queue = pending; pending = []; queue.forEach(cb => cb()); return result; }, async settle() { await new Promise(r => setImmediate(r)); return this.render(); }, unmount() { effects.forEach(e => e.cleanup?.()); }, get result() { return result; }, get updates() { return updates; } };
}
function hookApp(initial) { let props = initial; const app = hooksDriver(m => m("use-goal-approvals.ts").useGoalApprovals(props.adapter, props.employeeId ?? "emp_a", props.revision ?? 0, props.isCurrent)); app.render(); return Object.assign(app, { change(patch) { props = { ...props, ...patch }; return app.render(); } }); }

test("hook locks duplicate writes and reloads after success without recreating", async () => {
  const store = storeFor(), real = store.approvalAdapterForContext(); let writes = 0;
  const app = hookApp({ adapter: { list: real.list, async mutate(...args) { writes++; return real.mutate(...args); } } }); await app.settle();
  const first = app.result.mutate("g", "submit", { expectedVersion: 1, expectedApprovalRevision: 0 }); await app.result.mutate("g", "submit", { expectedVersion: 1, expectedApprovalRevision: 0 }); await first; app.render(); await app.settle();
  assert.equal(writes, 1); assert.match(app.result.notice, /Exact Goal version submitted/); assert.equal(app.result.data.submissions.length, 1); app.unmount();
});

test("confirmed save survives failed refresh, retry only reads and uncertain writes never retry automatically", async () => {
  let reads = 0, writes = 0, failRead = false;
  const base = approvalWorkspace(context());
  const app = hookApp({ adapter: { async list() { reads++; if (failRead) throw Error("read failed"); return base; }, async mutate() { writes++; failRead = true; return { simulated: true }; } } }); await app.settle();
  await app.result.mutate("g", "submit", { expectedVersion: 1, expectedApprovalRevision: 0 }); app.render(); await app.settle();
  assert.ok(app.result.error); assert.match(app.result.notice, /submitted/); failRead = false; app.result.retry(); app.render(); await app.settle(); assert.equal(writes, 1); assert.equal(reads, 3); app.unmount();
  for (const receipt of [undefined, { simulated: "yes" }]) {
    const a = hookApp({ adapter: { async list() { return base; }, async mutate() { writes++; if (!receipt) throw Error("connection lost"); return receipt; } } }); await a.settle();
    await a.result.mutate("g", "submit", { expectedVersion: 1, expectedApprovalRevision: 0 }); a.render(); const before = writes;
    await a.result.mutate("g", "submit", { expectedVersion: 1, expectedApprovalRevision: 0 }); assert.equal(writes, before); assert.equal(a.result.uncertain, true); a.unmount();
  }
});

test("late reads and writes cannot update another adapter/Employee or an unmounted workspace", async () => {
  const wait = deferred(), base = approvalWorkspace(context());
  const app = hookApp({ adapter: { list: () => wait.promise, mutate() {} } });
  app.change({ adapter: { async list() { return { ...base, self: { id: "new", name: "New Employee" }, myGoals: [] }; } }, employeeId: "new" }); await app.settle();
  wait.resolve(base); await app.settle(); assert.equal(app.result.data.self.id, "new"); app.unmount();
  const pendingWrite = deferred(), a = hookApp({ adapter: { async list() { return base; }, mutate: () => pendingWrite.promise } }); await a.settle();
  const writing = a.result.mutate("g", "submit", { expectedVersion: 1, expectedApprovalRevision: 0 }); a.unmount(); const before = a.updates; pendingWrite.resolve({ simulated: true }); await writing; assert.equal(a.updates, before);
});

test("decision form resets confirmation after decision/reason edits and preserves inputs after rejected save", async () => {
  const s = approvalWorkspace({ ...pending(), actor: reviewer }).submissions[0]; let writes = 0;
  const app = hooksDriver(m => m("goal-approvals.tsx").DecisionForm({ submission: s, employeeId: "emp_lead", disabled: false, save: async () => { writes++; } }));
  function find(node, name) { if (!React.isValidElement(node)) return null; if (node.props.name === name) return node; for (const child of React.Children.toArray(node.props.children)) { const value = find(child, name); if (value) return value; } return null; }
  let tree = app.render(); find(tree, "decision").props.onChange({ target: { value: "reject" } }); tree = app.render(); find(tree, "confirmed").props.onChange({ target: { checked: true } }); tree = app.render();
  await tree.props.onSubmit({ preventDefault() {} }); assert.equal(writes, 0);
  find(tree, "reason").props.onChange({ target: { value: "Clarify target" } }); tree = app.render(); assert.equal(find(tree, "confirmed").props.checked, false);
  find(tree, "confirmed").props.onChange({ target: { checked: true } }); tree = app.render(); await tree.props.onSubmit({ preventDefault() {} }); assert.equal(writes, 1);
  assert.equal(find(app.render(), "reason").props.value, "Clarify target"); app.unmount();
});

test("workspace UI uses complete counts and immutable review, while filtering by Plan ID", () => {
  const w = approvalWorkspace({ ...pending(), actor: reviewer });
  let controller = { data: w, loading: false, busy: false, uncertain: false, notice: "", actionError: "", retry() {}, mutate() {} };
  const m = modules({ react: { useId: () => "ui", useRef: () => ({ current: null }), useEffect() {}, useState: initial => [typeof initial === "function" ? initial() : initial, () => {}] }, imports: { "./use-goal-approvals": { useGoalApprovals: () => controller } } });
  const Component = m("goal-approvals.tsx").WorkspaceView;
  const html = renderToStaticMarkup(Component({ adapter: {}, employeeId: "emp_lead" }));
  assert.match(html, /Pending decisions/); assert.match(html, /Review submission/); assert.match(html, /value="p"/); assert.doesNotMatch(html, /DEMO IDENTITY/);
  controller = { ...controller, data: undefined, loading: false, error: "Unavailable" };
  const failed = renderToStaticMarkup(Component({ adapter: {}, employeeId: "emp_lead" })); assert.match(failed, /Retry loading approvals/); assert.doesNotMatch(failed, /Reliable APIs/);
});

test("duplicate Plan titles filter by distinct IDs and leave complete summary counts unchanged", () => {
  const c = pending(); c.plans = [...c.plans, { ...plan, id: "p2" }]; c.goals = [...c.goals, { ...goal, id: "g2", planId: "p2", title: "Second personal Goal" }];
  const data = approvalWorkspace(c), controller = { data, loading: false, busy: false, uncertain: false, notice: "", actionError: "", retry() {}, mutate() {} };
  const app = hooksDriver(m => m("goal-approvals.tsx").WorkspaceView({ adapter: {}, employeeId: "emp_a" }), { "./use-goal-approvals": { useGoalApprovals: () => controller } });
  function find(node, predicate) { if (!React.isValidElement(node)) return; if (predicate(node)) return node; for (const child of React.Children.toArray(node.props.children)) { const result = find(child, predicate); if (result) return result; } }
  let tree = app.render(); find(tree, n => n.type === "button" && n.props.children === "My submissions").props.onClick(); tree = app.render();
  assert.match(renderToStaticMarkup(tree), /Delivery Plan \(p\)/); assert.match(renderToStaticMarkup(tree), /Delivery Plan \(p2\)/);
  find(tree, n => n.props.name === "approvalPlan").props.onChange({ target: { value: "p2" } }); tree = app.render();
  const html = renderToStaticMarkup(tree); assert.match(html, /Second personal Goal/); assert.doesNotMatch(html, /<h2>Reliable APIs/);
  assert.match(html, /My pending submissions<\/small><strong>1<\/strong>/); app.unmount();
});

test("late mutation receipt cannot publish a notice into a different adapter and Employee", async () => {
  const wait = deferred(), base = approvalWorkspace(context());
  const app = hookApp({ adapter: { async list() { return base; }, mutate: () => wait.promise } }); await app.settle();
  const writing = app.result.mutate("g", "submit", { expectedVersion: 1, expectedApprovalRevision: 0 });
  app.change({ adapter: { async list() { return { ...base, self: { id: "new", name: "New Employee" }, myGoals: [] }; } }, employeeId: "new" }); await app.settle();
  wait.resolve({ simulated: true }); await writing; app.render(); assert.equal(app.result.data.self.id, "new"); assert.equal(app.result.notice, ""); assert.equal(app.result.busy, false); app.unmount();
});

test("unlinked or duplicate open attempts cannot authorize a new submission", () => {
  const c = pending(); c.goals = [{ ...c.goals[0], approval: "not_submitted", workflow: { revision: 1, currentSubmissionId: null } }];
  assert.equal(approvalWorkspace(c).myGoals[0].canSubmit, false); assert.throws(() => act(c, "submit"));
  const d = pending(); d.state = { ...d.state, records: [...d.state.records, { ...d.state.records[0], id: "second-open" }] };
  assert.equal(approvalWorkspace({ ...d, actor: reviewer }).submissions.some(s => s.canDecide), false);
});
