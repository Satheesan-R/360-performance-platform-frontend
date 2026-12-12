import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
const require = createRequire(import.meta.url), root = path.resolve("components/goals");
function modules() {
  const cache = new Map();
  function load(name) {
    const p = path.resolve(root, name); if (cache.has(p)) return cache.get(p);
    const exports = {}; cache.set(p, exports);
    vm.runInNewContext(ts.transpileModule(fs.readFileSync(p, "utf8"), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, {
      exports, structuredClone, TextEncoder, URL, URLSearchParams, AbortController, crypto: { randomUUID },
      require(n) { if (n === "react") return React; if (n === "next/link") return { default: ({ children, ...props }) => React.createElement("a", props, children) }; if (n.endsWith(".css")) return { default: new Proxy({}, { get: (_, k) => String(k) }) }; if (n.startsWith("./")) return load(`${n}.${fs.existsSync(path.resolve(root, n + ".ts")) ? "ts" : "tsx"}`); return require(n); },
    }, { filename: p }); return exports;
  } return load;
}
const load = modules(), { mutateApproval } = load("prototype-approvals.ts"), { appendCheckIn, checkInWorkspace } = load("prototype-check-ins.ts"), { decideVerification } = load("prototype-verification.ts");
const { completionWorkspace, mutateCompletion } = load("prototype-completion.ts"), { requestBody, decisionBody, decisionError, mutation, verifyWorkspace, validResult } = load("completion-validation.ts"), { createPrototypePlanStore } = load("prototype-plans.ts");
const fixtureFile = fs.readFileSync("tests/goals-check-ins.test.mjs", "utf8");
const fixtures = vm.runInNewContext(`(()=>{${fixtureFile.slice(fixtureFile.indexOf("const owner ="), fixtureFile.indexOf("const input ="))};return {context,owner,reviewer,delegate,approvalPolicy,goal,definition,milestone}})()`, { structuredClone, mutateApproval, Date });
const { owner, reviewer, delegate, approvalPolicy } = fixtures;
// Real UI09 -> UI10 -> UI11 provenance, not the supplied demonstration fixture.
let serial = 0;
function context(initial) {
  const c = { ...fixtures.context({}, initial), completionState: { records: [], events: [] } };
  c.goals[0].completion = { revision: 0, currentRequestId: null, confirmedCompletionId: null, completedAt: null };
  c.verificationPolicy = { assignments: ["k", "m"].map(krId => ({ goalId: "g", krId, employeeId: reviewer.employee.id, userId: reviewer.id, name: "Independent verifier" })), historyGrants: [], ownProgressOnlyGoalIds: ["g"] };
  c.completionPolicy = { completePlanIds: ["p"], assignments: [{ goalId: "g", ownerUserId: owner.id, employeeId: reviewer.employee.id, userId: reviewer.id, name: "Independent superior" }], grants: [owner, reviewer].map(a => ({ goalId: "g", employeeId: a.employee.id, userId: a.id, request: a === owner, history: true, proof: true })) };
  return c;
}
function append(c, krId, actual) {
  return { ...c, ...appendCheckIn({ ...c, actor: owner }, "g", krId, { actual, comment: "Exact submitted achievement", evidenceLinks: krId === "k" ? ["https://example.com/report"] : [], expectedVersion: c.goals[0].version, expectedApprovalRevision: c.goals[0].workflow.revision, expectedCheckInRevision: c.goals[0].checkInRevision }, () => `ci-${++serial}`) };
}
function accept(c, index = -1, decision = "accepted") {
  const r = c.state.records.filter(r => r.status === "pending").at(index), g = c.goals.find(g => g.id === r.goalId);
  return { ...c, ...decideVerification({ ...c, actor: reviewer }, g.id, r.krId, r.id, { decision, reason: decision === "rejected" ? "Insufficient evidence" : "", confirmed: true, expectedVersion: g.version, expectedApprovalRevision: g.workflow.revision, expectedCheckInRevision: g.checkInRevision, expectedSequence: r.sequence }) };
}
function ready(initial, actual = 10) { let c = accept(append(context(initial), "k", actual)); c = accept(append(c, "m", 1)); return { ...c, actor: owner }; }
function request(c) { const g = completionWorkspace({ ...c, actor: owner }).goals.find(g => g.id === "g"), next = mutateCompletion({ ...c, actor: owner }, "g", null, requestBody(g, "Verified outcomes"), () => `cr-${++serial}`); return { ...c, goals: next.goals, completionState: next.state, result: next.result }; }
function decide(c, decision = "confirmed", reason = "") { const r = completionWorkspace({ ...c, actor: reviewer }).requests.at(-1), next = mutateCompletion({ ...c, actor: reviewer }, r.goalId, r.id, decisionBody(r, decision, reason), () => `unused-${++serial}`); return { ...c, goals: next.goals, completionState: next.state, result: next.result }; }
const signal = () => new AbortController().signal;
function storeFor(c, actor = owner) { const store = createPrototypePlanStore(c.plans, { objectives: c.goals, approvalState: c.approvals.state, approvalPolicy, checkInPolicy: c.policy, checkInState: c.state, verificationPolicy: c.verificationPolicy, aggregationPolicy: c.aggregationPolicy, completionState: c.completionState, completionPolicy: c.completionPolicy, businessNow: () => c.now }); store.setContext("fixed", actor); return store; }
function tree(mode = "children_only") {
  const parent = { ...structuredClone(fixtures.goal), id: "parent", title: "Engineering outcome", scope: "team", ownerName: "Employee A", parentId: null, standaloneReason: "Team outcome", completion: { revision: 0, currentRequestId: null, confirmedCompletionId: null, completedAt: null } };
  const child = { ...structuredClone(fixtures.goal), parentId: "parent", standaloneReason: null };
  let a = { goals: [child, parent], plans: context().plans, actor: owner, policy: approvalPolicy, state: { records: [], events: [] } };
  for (const [action, actor, extra] of [["submit", owner, {}], ["decide", reviewer, { submissionId: "child-definition", decision: "approve", reason: "", confirmed: true }], ["activate", owner, {}]]) { a.actor = actor; a = { ...a, ...mutateApproval(a, "g", action, { expectedVersion: 1, expectedApprovalRevision: a.goals[0].workflow.revision, ...extra }, () => "child-definition", "2027-01-01T00:00:00Z") }; }
  let c = context(); c.goals = a.goals; c.approvals = a; c.goals[0].completion = { revision: 0, currentRequestId: null, confirmedCompletionId: null, completedAt: null };
  c = accept(append(accept(append(c, "k", 10)), "m", 1)); c = decide(request(c));
  c.actor = owner;
  const p = c.goals.find(g => g.id === "parent"), configuration = { mode, ownShareBps: mode === "blended" ? 4000 : 0, childShareBps: mode === "blended" ? 6000 : 10000, children: [{ goalId: "g", weightBps: 10000 }] };
  Object.assign(p, { aggregationMode: mode, aggregationConfiguration: configuration, keyResults: mode === "blended" ? structuredClone(fixtures.goal.keyResults) : [] });
  c.aggregationPolicy = { grants: [owner, reviewer].flatMap(a => ["g", "parent"].map(goalId => ({ goalId, employeeId: a.employee.id, userId: a.id, read: true, configure: true }))), completeParents: ["parent"], organizations: { g: "org", parent: "org" }, contributors: [{ parentId: "parent", childId: "g", eligible: true }] };
  a = { ...c.approvals, goals: c.goals, actor: owner, aggregationPolicy: c.aggregationPolicy };
  a = { ...a, ...mutateApproval(a, "parent", "submit", { expectedVersion: 1, expectedApprovalRevision: 0 }, () => "parent-definition", "2027-01-01T00:00:00Z") };
  a.actor = reviewer; a = { ...a, ...mutateApproval(a, "parent", "decide", { expectedVersion: 1, expectedApprovalRevision: 1, submissionId: "parent-definition", decision: "approve", reason: "", confirmed: true }, () => "unused", "2027-01-01T00:00:00Z") };
  // Imported trusted active aggregate: UI12's activation guard remains intact.
  a.state.events.push({ submissionId: "parent-definition", goalId: "parent", status: "activated", revision: 3, at: "2027-01-01T00:00:00Z", reason: null, actorId: owner.employee.id });
  c.goals = a.goals.map(g => g.id === "parent" ? { ...g, status: "active", workflow: { revision: 3, currentSubmissionId: null }, reportedProgress: 100, verifiedProgress: 100 } : g); c.approvals = a;
  if (mode === "blended") {
    const parentRecords = c.state.records.map(r => ({ ...structuredClone(r), id: `parent-${r.id}`, goalId: "parent", submission: { ...r.submission, goalTitle: "Engineering outcome" } }));
    const parentAudits = c.state.decisions.map(d => ({ ...d, checkInId: `parent-${d.checkInId}`, goalId: "parent" }));
    c.state = { records: [...c.state.records, ...parentRecords], decisions: [...c.state.decisions, ...parentAudits] }; c.goals.find(g => g.id === "parent").checkInRevision = 4;
    c.goals.find(g => g.id === "parent").keyResults = c.goals.find(g => g.id === "parent").keyResults.map(k => ({ ...k, hasCheckIns: true, canEdit: false }));
  }
  c.completionPolicy.assignments.push({ ...c.completionPolicy.assignments[0], goalId: "parent" });
  c.completionPolicy.grants.push(...c.completionPolicy.grants.filter(g => g.goalId === "g").map(g => ({ ...g, goalId: "parent" })));
  return c;
}

test("eligible owner requests an immutable snapshot; confirmation is separate and freezes the Goal", () => {
  const c = ready(), before = JSON.stringify(c), pending = request(c), row = completionWorkspace(pending).requests[0], saved = decide(pending);
  assert.equal(JSON.stringify(c), before); assert.equal(pending.goals[0].status, "active"); assert.equal(row.status, "pending"); assert.equal(row.snapshot.measurements[0].actual, 10);
  assert.equal(saved.goals[0].status, "completed"); assert.equal(saved.goals[0].completion.revision, 2); assert.equal(saved.goals[0].completion.currentRequestId, null); assert.equal(saved.goals[0].completion.confirmedCompletionId, row.id);
  assert.equal(saved.goals[0].version, c.goals[0].version); assert.equal(saved.goals[0].checkInRevision, c.goals[0].checkInRevision); assert.equal(saved.state.decisions.length, 2);
  assert.equal(JSON.stringify(saved.completionState.records), JSON.stringify(pending.completionState.records)); assert.equal(saved.completionState.events.length, 1);
  assert.ok(validResult(saved.result, decisionBody({ ...row, current: completionWorkspace({ ...pending, actor: reviewer }).requests[0].current }, "confirmed", ""), "confirmed", row.id));
});
test("rounded 100 percent never substitutes for exact increase/decrease/milestone targets", () => {
  assert.equal(completionWorkspace(ready(undefined, 9.9999)).goals[0].canRequest, false);
  const decrease = { ...fixtures.goal, keyResults: [{ ...fixtures.definition, type: "decrease", baseline: 20, target: 5 }, fixtures.milestone] };
  assert.equal(completionWorkspace(ready(decrease, 5.0001)).goals[0].canRequest, false); assert.equal(completionWorkspace(ready(decrease, 5)).goals[0].canRequest, true);
  const c = accept(append(accept(append(context(), "k", 10)), "m", 0)); assert.equal(completionWorkspace(c).goals[0].eligible, false);
});
test("missing acceptance and older pending records block; rejected latest permits accepted fallback", () => {
  assert.equal(completionWorkspace(append(context(), "k", 10)).goals[0].canRequest, false);
  let c = append(append(context(), "k", 6), "k", 10); c = accept(c); c = accept(append(c, "m", 1)); assert.equal(completionWorkspace(c).goals[0].eligible, false);
  c = accept(c, -1, "rejected"); assert.equal(completionWorkspace(c).goals[0].canRequest, true);
  c = accept(append(c, "k", 9), -1, "rejected"); assert.equal(completionWorkspace(c).goals[0].snapshot.measurements[0].actual, 10); assert.equal(completionWorkspace(c).goals[0].canRequest, true);
});
test("unknown counters, missing provenance, forged audits, baseline and incomplete graph fail closed", () => {
  for (const change of [c => delete c.goals[0].completion, c => c.goals[0].knownCheckInHistory = false, c => c.state.records[0].submission = undefined, c => c.state.decisions[0].verifierId = owner.employee.id, c => c.approvals.state.events = [], c => c.completionPolicy.completePlanIds = [], c => c.state.records[0].evidenceLinks = [], c => c.state.records[0].evidenceLinks = ["javascript:alert(1)"]]) { const c = ready(); change(c); assert.equal(completionWorkspace(c).goals[0].canRequest, false); }
  const c = ready(); delete c.goals[0].version; assert.equal(completionWorkspace(c).goals[0].current, null);
});
test("owner, submitting User alias, role-only and unassigned reviewers cannot decide", () => {
  const c = request(ready());
  for (const actor of [owner, delegate, { ...reviewer, id: owner.id }, { ...reviewer, employee: { ...reviewer.employee, id: owner.employee.id } }]) assert.equal(completionWorkspace({ ...c, actor }).requests.some(r => r.canDecide), false);
  assert.equal(completionWorkspace({ ...c, actor: reviewer, completionPolicy: undefined }).available, false);
});
test("reason/review validation and all four revision guards reject duplicate or client authority fields", () => {
  const c = request(ready()), r = completionWorkspace({ ...c, actor: reviewer }).requests[0], b = decisionBody(r, "confirmed", "");
  assert.ok(decisionError(r, reviewer.employee.id, "rejected", " ", true)); assert.ok(decisionError(r, reviewer.employee.id, "confirmed", "", false));
  for (const k of ["expectedVersion", "expectedApprovalRevision", "expectedCheckInRevision", "expectedCompletionRevision"]) assert.throws(() => mutateCompletion({ ...c, actor: reviewer }, "g", r.id, { ...b, [k]: b[k] + 1 }, randomUUID));
  for (const k of ["ownerId", "actorId", "actual", "progress", "snapshot", "status"]) assert.throws(() => mutation({ ...b, [k]: true }, true));
  assert.throws(() => mutation({ ...b, confirmed: false }, true)); assert.throws(() => mutation({ ...b, reason: "x".repeat(1001) }, true));
  assert.throws(() => decide(decide(c))); assert.throws(() => request(c));
});
test("proof invalidation blocks confirmation; stale rejection uses fresh revisions and preserves original proof", () => {
  let c = request(ready()); const original = JSON.stringify(c.completionState.records[0]); c = append(c, "k", 11);
  const r = completionWorkspace({ ...c, actor: reviewer }).requests[0]; assert.equal(r.stale, true); assert.equal(r.canConfirm, false); assert.equal(r.canDecide, true); assert.equal(r.current.checkInRevision, 5);
  assert.throws(() => decide(c)); const rejected = decide(c, "rejected", "Proof changed after the request"); assert.equal(rejected.goals[0].status, "active"); assert.equal(JSON.stringify(rejected.completionState.records[0]), original);
  c = accept(rejected); const resubmitted = request(c); assert.equal(resubmitted.completionState.records.length, 2); assert.equal(decide(resubmitted).completionState.events.length, 2);
});
test("restricted proof omits evidence and children while independent rejection remains possible", () => {
  const c = request(ready()); c.completionPolicy.grants = c.completionPolicy.grants.map(g => ({ ...g, proof: g.employeeId !== reviewer.employee.id }));
  const r = completionWorkspace({ ...c, actor: reviewer }).requests[0]; assert.equal(r.snapshot.restricted, true); assert.equal(r.snapshot.measurements.length, 0); assert.equal(r.snapshot.configuration, null); assert.equal(r.canConfirm, false); assert.equal(r.canDecide, true);
  assert.doesNotMatch(JSON.stringify(r), /example.com|fingerprint|owner-user/); assert.equal(decide(c, "rejected", "Supporting proof unavailable").goals[0].status, "active");
});
test("active Plan permits completion after check-in window; inactive Plans block writes", () => {
  const c = ready(); c.now = new Date("2028-01-01T00:00:00Z"); assert.equal(completionWorkspace(c).goals[0].canRequest, true);
  for (const status of ["draft", "closed", "archived"]) { const n = structuredClone(c); n.plans[0].status = status; assert.equal(completionWorkspace(n).goals[0].canRequest, false); }
});
test("shared adapter isolates identity, publishes once and survives subscriber failure", async () => {
  const c = ready(), store = storeFor(c), adapter = store.completionAdapterForContext("fixed"), w = await adapter.load(signal()); let notifications = 0;
  const unsubscribe = store.subscribe(() => { notifications++; throw Error("Subscriber failure"); }); const result = await adapter.request("g", requestBody(w.goals[0], "Owner reviewed")); unsubscribe();
  assert.equal(result.requestStatus, "pending"); assert.equal(notifications, 1); assert.equal(store.getObjectives()[0].status, "active");
  const late = adapter.load(signal()); store.setContext("other", delegate); await assert.rejects(late); await assert.rejects(adapter.request("g", requestBody(w.goals[0], "Old identity")));
  assert.equal((await store.completionAdapterForContext("other").load(signal())).requests.length, 0);
});
test("completed shared Goals lock check-ins, verification, definitions and aggregation", async () => {
  const c = decide(request(ready())), store = storeFor(c), w = checkInWorkspace({ ...c, actor: owner });
  assert.equal(w.goals[0].keyResults[0].canCheckIn, false); await assert.rejects(store.detailAdapterForContext("fixed", true).edit("g", "k", { ...fixtures.definition, expectedVersion: 1 }));
  assert.equal((await store.myGoalsAdapterForContext("fixed").list({ planId: "", search: "", status: "all", page: 1, limit: 6 }, signal())).summary.completed, 1);
  assert.equal((await store.aggregationAdapterForContext("fixed").get("g", signal())).canConfigure, false);
});
test("malformed, partial, duplicate and oversized completion responses never produce partial counts", () => {
  const w = completionWorkspace(ready());
  for (const patch of [{ complete: false }, { available: false }, { self: { id: "other", name: "Other" } }, { goals: [w.goals[0], w.goals[0]] }, { goals: Array(2001).fill(w.goals[0]) }, { goals: [{ ...w.goals[0], current: null, canRequest: true }] }, { goals: [{ ...w.goals[0], snapshot: { ...w.goals[0].snapshot, measurements: [] } }] }, { goals: [{ ...w.goals[0], snapshot: { ...w.goals[0].snapshot, version: null } }] }]) assert.throws(() => verifyWorkspace({ ...w, ...patch }, owner.employee.id));
});
test("reference screen uses exact measurements, safe links and no demo controls", () => {
  const { Proof } = load("completion-requests.tsx"), s = completionWorkspace(ready()).goals[0].snapshot;
  const html = renderToStaticMarkup(React.createElement(Proof, { snapshot: s })); assert.match(html, /Verified actual 10/); assert.match(html, /noopener noreferrer/); assert.doesNotMatch(html, /Reset demo|Demo identity|Scenario/);
  const legacy = fs.readFileSync("components/goals/workspace.tsx", "utf8"); assert.doesNotMatch(legacy, /status: "completed" \}\)\}>Complete objective/); assert.match(legacy, /editor.status !== "completed"/);
});
test("children-only requires valid independent child proof and permits zero own KRs", () => {
  const c = tree(), g = completionWorkspace(c).goals.find(g => g.id === "parent"); assert.equal(g.canRequest, true); assert.equal(g.snapshot.measurements.length, 0); assert.equal(g.snapshot.children[0].completionId, c.goals[0].completion.confirmedCompletionId);
  const next = mutateCompletion(c, "parent", null, requestBody(g, "Independent child outcome complete"), () => "parent-request"), pending = { ...c, goals: next.goals, completionState: next.state, actor: reviewer }, r = completionWorkspace(pending).requests.find(r => r.id === "parent-request");
  assert.equal(mutateCompletion(pending, "parent", r.id, decisionBody(r, "confirmed", ""), randomUUID).goals.find(g => g.id === "parent").status, "completed");
});
test("blended requires exact accepted targets in both branches", () => {
  const c = tree("blended"); assert.equal(completionWorkspace(c).goals.find(g => g.id === "parent").canRequest, true);
  c.state.records.find(r => r.goalId === "parent" && r.krId === "k").actual = 9.9999;
  assert.equal(completionWorkspace(c).goals.find(g => g.id === "parent").canRequest, false);
});
test("active, cancelled, legacy completed and unavailable children cannot establish completion", () => {
  for (const change of [c => { c.goals[0].status = "active"; c.goals[0].completion = { revision: 0, currentRequestId: null, confirmedCompletionId: null, completedAt: null }; c.completionState = { records: [], events: [] }; }, c => { c.goals[0].status = "cancelled"; delete c.goals[0].completion; c.completionState = { records: [], events: [] }; }, c => { delete c.goals[0].completion; c.completionState = { records: [], events: [] }; }, c => c.aggregationPolicy.contributors = []]) {
    const c = tree(); change(c); const g = completionWorkspace(c).goals.find(g => g.id === "parent"); assert.equal(g.canRequest, false); assert.equal(g.snapshot.children[0].weightBps, 10000);
  }
});
test("child proof permissions redact the entire reference graph without leaking private titles or IDs", () => {
  const c = tree(); c.completionPolicy.grants = c.completionPolicy.grants.filter(g => g.goalId !== "g");
  const row = completionWorkspace(c).goals.find(g => g.id === "parent"); assert.equal(row.snapshot.restricted, true); assert.equal(row.snapshot.children.length, 0); assert.equal(row.canRequest, false);
});
test("coordinator refreshes active ancestors atomically and keeps frozen ancestors locked", () => {
  const c = request(ready()), parent = { ...structuredClone(c.goals[0]), id: "ancestor", title: "Ancestor", scope: "organization", aggregationMode: "children_only", aggregationConfiguration: { mode: "children_only", ownShareBps: 0, childShareBps: 10000, children: [{ goalId: "g", weightBps: 10000 }] }, completion: { revision: 0, currentRequestId: null, confirmedCompletionId: null, completedAt: null }, reportedProgress: 12, verifiedProgress: 12 };
  // A post-request structural change must first stale the request.
  c.goals.push(parent); c.goals[0].parentId = "ancestor"; assert.equal(completionWorkspace({ ...c, actor: reviewer }).requests[0].canConfirm, false);
  const valid = tree(), { coordinatedProgress } = load("prototype-progress.ts"); valid.goals.find(g => g.id === "parent").reportedProgress = 5;
  assert.equal(coordinatedProgress(valid, "g", ["p"]).find(g => g.id === "parent").reportedProgress, 100); assert.equal(valid.goals.find(g => g.id === "parent").reportedProgress, 5);
  valid.goals.find(g => g.id === "parent").status = "completed"; assert.throws(() => coordinatedProgress(valid, "g", ["p"]));
});
test("a subtree measurement change stales the exact parent request even if it still displays 100 percent", () => {
  const c = tree(), row = completionWorkspace(c).goals.find(g => g.id === "parent"), next = mutateCompletion(c, "parent", null, requestBody(row, "All selected proof reviewed"), () => "parent-request"), pending = { ...c, goals: next.goals, completionState: next.state, actor: reviewer };
  pending.state = structuredClone(pending.state); pending.state.records[0].actual = 11;
  const request = completionWorkspace(pending).requests.find(r => r.id === "parent-request"); assert.equal(request.stale, true); assert.equal(request.canConfirm, false); assert.equal(request.snapshot.children[0].completionId, c.goals[0].completion.confirmedCompletionId);
  assert.equal(request.canDecide, true); assert.equal(mutateCompletion(pending, "parent", request.id, decisionBody(request, "rejected", "Child proof changed"), randomUUID).result.requestStatus, "rejected");
});
test("Plan-wide revision guard prevents reentrant mutations from being overwritten", async () => {
  const c = ready(); let store, calls = 0, other;
  store = createPrototypePlanStore(c.plans, { objectives: c.goals, approvalState: c.approvals.state, approvalPolicy, checkInPolicy: c.policy, checkInState: c.state, verificationPolicy: c.verificationPolicy, completionState: c.completionState, completionPolicy: c.completionPolicy, businessNow: () => c.now, createId() {
    calls++; if (calls === 1) other = store.createAdapter.create({ title: "Concurrent Plan", description: "Keep this committed change", startDate: "2027-01-01", endDate: "2027-12-31", approvalRequired: true, graceDays: 0 }); return `generated-${calls}`;
  } });
  store.setContext("fixed", { ...owner, role: "hr" }); const adapter = store.completionAdapterForContext("fixed"), row = (await adapter.load(signal())).goals[0];
  await assert.rejects(adapter.request("g", requestBody(row, "Reviewed")), e => e.code === "STALE_REVISION"); await other;
  assert.equal(store.getPlans().some(p => p.title === "Concurrent Plan"), true); assert.equal((await adapter.load(signal())).requests.length, 0); assert.equal(store.getObjectives()[0].completion.revision, 0);
});
