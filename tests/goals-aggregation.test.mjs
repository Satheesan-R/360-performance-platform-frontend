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
    const file = path.resolve(root, name); if (cache.has(file)) return cache.get(file);
    const exports = {}; cache.set(file, exports);
    vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, {
      exports, structuredClone, TextEncoder, URL, URLSearchParams, AbortController, crypto: { randomUUID },
      require(n) { if (n === "react") return React; if (n === "next/link") return { default: ({ children, ...props }) => React.createElement("a", props, children) }; if (n.endsWith(".css")) return { default: new Proxy({}, { get: (_, k) => String(k) }) }; if (n.startsWith("./")) return load(`${n}.${fs.existsSync(path.resolve(root, n + ".ts")) ? "ts" : "tsx"}`); return require(n); },
    }, { filename: file }); return exports;
  }
  return load;
}
const load = modules(), { createPrototypePlanStore } = load("prototype-plans.ts"), { aggregationView, saveAggregation } = load("prototype-aggregation.ts"), { bps, errors, preview, ownConfig, validConfig, configKey, verifyView, validReceipt, saveRequest, hasContributionDependency } = load("aggregation-validation.ts"), { mutateApproval, approvalWorkspace, hasApprovedDefinition } = load("prototype-approvals.ts");
// Fixed trusted test contexts; none of these records or policies enter production.
const owner = { id: "owner-user", role: "hr", employee: { id: "employee-owner", label: "Goal Owner", departmentIds: [], teamIds: [] } };
const reviewer = { id: "reviewer-user", role: "department_manager", employee: { id: "employee-reviewer", label: "Independent Reviewer", departmentIds: [], teamIds: [] } };
const plan = { id: "p", title: "Delivery Plan", description: "Delivery", status: "active", canViewDetails: true, approvalRequired: true, version: 1, visibleObjectives: 3, startDate: "2026-01-01", endDate: "2028-12-31", graceDays: 0 };
const kr = { id: "k", title: "Complete APIs", type: "increase", baseline: 0, target: 10, unit: "APIs", evidenceRequired: false, reportedActual: null, verifiedActual: null, reportedProgress: 0, verifiedProgress: null, hasCheckIns: false, canEdit: true };
const parent = { id: "g", title: "Delivery objective", description: "Deliver reliable services", planId: "p", planTitle: "Delivery Plan", scope: "organization", ownerId: owner.employee.id, ownerName: "Goal Owner", status: "draft", approval: "not_submitted", version: 3, aggregationMode: "own_key_results", parentId: null, departmentId: null, teamId: null, standaloneReason: null, keyResults: [kr], definitionAccess: true, canViewDetails: true, reportedProgress: 0, verifiedProgress: null, workflow: { revision: 0, currentSubmissionId: null }, knownCheckInHistory: true, checkInRevision: 0 };
const children = [{ ...parent, id: "a", title: "Backend outcome", scope: "team", parentId: "g", status: "active", approval: "approved", reportedProgress: 80, verifiedProgress: 60 }, { ...parent, id: "b", title: "Frontend outcome", scope: "individual", parentId: "g", status: "completed", approval: "approved", reportedProgress: 50, verifiedProgress: 40 }];
const policy = { eligibleOwnerIds: [owner.employee.id], approvers: { [owner.employee.id]: { id: reviewer.employee.id, actorId: reviewer.id, name: "Independent Reviewer", eligible: true } } };
const aggregationPolicy = { grants: [owner, reviewer].flatMap(actor => ["g", "a", "b"].map(goalId => ({ goalId, employeeId: actor.employee.id, userId: actor.id, read: true, configure: actor === owner }))), completeParents: ["g"], organizations: { g: "organization", a: "organization", b: "organization" }, contributors: ["a", "b"].map(childId => ({ parentId: "g", childId, eligible: true })) };
const blended = { mode: "blended", ownShareBps: 4000, childShareBps: 6000, children: [{ goalId: "a", weightBps: 6000 }, { goalId: "b", weightBps: 4000 }] };
const childOnly = { ...blended, mode: "children_only", ownShareBps: 0, childShareBps: 10000 };
function context(patch = {}) {
  const goals = structuredClone([parent, ...children]), plans = structuredClone([plan]);
  const approvals = { goals, plans, actor: owner, policy: structuredClone(policy), aggregationPolicy: structuredClone(aggregationPolicy), state: { records: [], events: [] } };
  return { goals, plans, actor: owner, state: { records: [] }, approvals, aggregationPolicy: approvals.aggregationPolicy, now: new Date("2027-03-15T08:00:00Z"), ...patch };
}
function body(c, configuration = childOnly, patch = {}) { const g = c.goals[0]; return { configuration: structuredClone(configuration), reason: "Explicit contribution rules", confirmed: true, expectedVersion: g.version, expectedApprovalRevision: g.workflow.revision, expectedCheckInRevision: g.checkInRevision, ...patch }; }
function storeFor(c = context(), actor = owner) { const store = createPrototypePlanStore(c.plans, { objectives: c.goals, approvalPolicy: c.approvals.policy, approvalState: c.approvals.state, checkInState: c.state, aggregationPolicy: c.aggregationPolicy, businessNow: () => c.now }); store.setContext("fixed-context", actor); return store; }
const signal = () => new AbortController().signal;
function workflow(c, action, extra = {}) { const next = mutateApproval({ ...c.approvals, goals: c.goals, plans: c.plans, actor: c.actor, aggregationPolicy: c.aggregationPolicy }, "g", action, { expectedVersion: c.goals[0].version, expectedApprovalRevision: c.goals[0].workflow.revision, ...extra }, () => "submission", "2027-03-15T08:00:00Z"); return { ...c, goals: next.goals, approvals: { ...c.approvals, state: next.state } }; }

test("integer basis points reject precision loss, malformed percentages and invalid totals", () => {
  assert.equal(bps("33.33"), 3333); assert.equal(bps("0.01"), 1);
  for (const value of ["33.333", "-1", "101", "1e2", "", "Infinity"]) assert.equal(bps(value), null);
  for (const config of [{ ...childOnly, children: [childOnly.children[0]] }, { ...blended, ownShareBps: 0 }, { ...childOnly, children: [{ goalId: "a", weightBps: 10000 }, { goalId: "b", weightBps: 0 }] }, { ...childOnly, children: [{ goalId: "a", weightBps: 5000 }, { goalId: "a", weightBps: 5000 }] }]) assert.equal(validConfig(config), false);
  assert.equal(validConfig(childOnly, "individual"), false); assert.equal(validConfig(ownConfig(), "individual"), true);
});
test("own projection is independent of cached Goal totals and unknown own history stays unavailable", () => {
  const c = context(); c.goals[0].reportedProgress = 99; c.goals[0].verifiedProgress = 88;
  const v = aggregationView(c, "g"); assert.equal(v.ownProgress.reported, 0); assert.equal(v.ownProgress.verified, 0); assert.equal(v.ownProgress.verificationIncomplete, true); assert.equal(v.currentProgress.reported, 99);
  c.goals[0].knownCheckInHistory = undefined; assert.equal(aggregationView(c, "g").ownProgress.reported, null); assert.equal(aggregationView(c, "g").canConfigure, false);
});
test("preview models all modes without authoritative mutations or intermediate rounding", () => {
  const c = context(), v = aggregationView(c, "g"); v.ownProgress = { reported: 80, verified: 60, verificationIncomplete: true };
  assert.equal(preview(v, ownConfig()).reported, 80); assert.equal(preview(v, childOnly).reported, 68); assert.equal(preview(v, childOnly).verified, 52);
  assert.ok(Math.abs(preview(v, blended).reported - 72.8) < 1e-10); assert.ok(Math.abs(preview(v, blended).verified - 55.2) < 1e-10);
  const fraction = { ...blended, ownShareBps: 3333, childShareBps: 6667 }; assert.ok(Math.abs(preview(v, fraction).reported - (80 * .3333 + 68 * .6667)) < 1e-10);
  assert.equal(c.goals[0].reportedProgress, 0); v.children[0].progress.verified = null; assert.equal(preview(v, blended).verified, null);
});
test("cancelled retained contributions stay zero at the same weight and cannot be newly included or reweighted", () => {
  const c = context(); c.goals[0].aggregationMode = "blended"; c.goals[0].aggregationConfiguration = structuredClone(blended); c.goals[2].status = "cancelled";
  const v = aggregationView(c, "g"); v.ownProgress = { reported: 80, verified: 60, verificationIncomplete: true };
  assert.equal(errors(v, blended).length, 0); assert.ok(Math.abs(preview(v, blended).reported - 60.8) < 1e-10); assert.ok(Math.abs(preview(v, blended).verified - 45.6) < 1e-10); assert.equal(preview(v, blended).verificationIncomplete, true);
  assert.ok(errors(v, { ...blended, children: [{ goalId: "a", weightBps: 5000 }, { goalId: "b", weightBps: 5000 }] }).length);
  v.current = ownConfig(); assert.ok(errors(v, blended).length);
});
test("direct parent, same Plan/organization, narrower scope and explicit eligibility are mandatory", () => {
  for (const change of [c => c.goals[1].parentId = "other", c => c.goals[1].planId = "other", c => c.goals[1].scope = "organization", c => c.goals[1].status = "draft", c => c.goals[1].approval = "pending", c => c.aggregationPolicy.organizations.a = "different", c => c.aggregationPolicy.contributors = [], c => c.aggregationPolicy.completeParents = []]) {
    const c = context(); change(c); assert.throws(() => saveAggregation(c, "g", body(c)));
  }
});
test("authorized projection redacts inaccessible selected IDs and fails closed on incomplete or duplicate graphs", () => {
  const c = context(); c.goals[0].aggregationMode = "children_only"; c.goals[0].aggregationConfiguration = structuredClone(childOnly); c.actor = reviewer;
  c.aggregationPolicy.grants = c.aggregationPolicy.grants.filter(g => !(g.goalId === "b" && g.employeeId === reviewer.employee.id)); c.goals[2].ownerId = "another";
  const v = aggregationView(c, "g"); assert.equal(v.current, null); assert.equal(v.childrenComplete, false); assert.equal(v.canConfigure, false); assert.doesNotMatch(JSON.stringify(v), /Frontend outcome|"goalId":"b"/);
  c.goals.push(c.goals[0]); assert.throws(() => aggregationView(c, "g"));
});
test("draft save versions definition, clears approval, preserves progress and produces a separate immutable audit", () => {
  const c = context(), before = JSON.stringify(c), input = body(c), next = saveAggregation(c, "g", input);
  assert.equal(next.result.version, 4); assert.equal(next.goals[0].workflow.revision, 1); assert.equal(next.goals[0].approval, "not_submitted"); assert.equal(next.goals[0].checkInRevision, 0);
  assert.equal(next.goals[0].reportedProgress, 0); assert.equal(next.goals[0].verifiedProgress, null); assert.equal(next.audit.reason, input.reason); assert.equal(next.audit.actorId, owner.id); assert.equal(JSON.stringify(c), before); assert.equal(validReceipt(next.result, input), true);
});
test("new alignment never selects itself and no-op/reordered configurations do not create versions", () => {
  const c = context(), saved = saveAggregation(c, "g", body(c)); c.goals = saved.goals; c.goals.push({ ...c.goals[1], id: "new", title: "Newly aligned" });
  const v = aggregationView(c, "g"); assert.equal(v.current.children.length, 2); assert.equal(v.current.children.some(x => x.goalId === "new"), false);
  assert.throws(() => saveAggregation(c, "g", body(c, { ...childOnly, children: [...childOnly.children].reverse() })), /Change the configuration/);
  assert.equal(configKey(childOnly), configKey({ ...childOnly, children: [...childOnly.children].reverse() }));
});
test("all revisions, reason, confirmation, strict payload fields and receipt matching are enforced", () => {
  const c = context(), input = body(c);
  for (const field of ["expectedVersion", "expectedApprovalRevision", "expectedCheckInRevision"]) assert.throws(() => saveAggregation(c, "g", { ...input, [field]: input[field] + 1 }));
  for (const patch of [{ reason: " " }, { reason: "x".repeat(1001) }, { confirmed: false }, { actorId: "override" }, { progress: 90 }, { configuration: { ...childOnly, unexpected: 1 } }]) assert.throws(() => saveAggregation(c, "g", { ...input, ...patch }));
  assert.equal(saveRequest("g/x", input).path, "/objectives/g%2Fx/aggregation"); assert.equal(validReceipt({ version: 99, configuration: childOnly, simulated: true }, input), false);
});
test("pending/approved/lifecycle/Plan locks and unknown or recorded history cannot be bypassed", () => {
  for (const change of [c => c.goals[0].approval = "pending", c => c.goals[0].approval = "approved", c => c.goals[0].status = "active", c => c.goals[0].status = "completed", c => c.goals[0].status = "cancelled", c => c.plans[0].status = "closed", c => c.plans[0].status = "archived", c => c.goals[0].knownCheckInHistory = undefined, c => c.goals[0].checkInRevision = 1, c => c.goals[0].keyResults[0].hasCheckIns = true]) { const c = context(); change(c); assert.equal(aggregationView(c, "g").canConfigure, false); assert.throws(() => saveAggregation(c, "g", body(c))); }
  const c = context(); c.aggregationPolicy = undefined; assert.equal(aggregationView(c, "g").canConfigure, false);
});
test("children-only without own KRs enters existing UI09, snapshots exact weights and remains separate from activation", () => {
  let c = context(); c.goals[0].keyResults = []; c.goals = saveAggregation(c, "g", body(c)).goals;
  c = workflow(c, "submit"); const snapshot = JSON.stringify(c.approvals.state.records[0]);
  assert.equal(c.approvals.state.records[0].snapshot.keyResults.length, 0); assert.equal(configKey(c.approvals.state.records[0].snapshot.configuration), configKey(childOnly));
  c.actor = reviewer; const w = approvalWorkspace({ ...c.approvals, goals: c.goals, plans: c.plans, actor: reviewer, aggregationPolicy: c.aggregationPolicy }); assert.equal(w.submissions[0].canDecide, true);
  c = workflow(c, "decide", { submissionId: "submission", decision: "approve", reason: "", confirmed: true }); c.actor = owner;
  assert.equal(c.goals[0].status, "draft"); assert.throws(() => workflow(c, "activate")); assert.equal(JSON.stringify(c.approvals.state.records[0]), snapshot);
});
test("pending and approved definitions lock configuration; selected child drift blocks decisions", () => {
  let c = context(); c.goals = saveAggregation(c, "g", body(c, blended)).goals; c = workflow(c, "submit");
  assert.throws(() => saveAggregation(c, "g", body(c, childOnly)));
  c.goals[1].status = "cancelled"; c.actor = reviewer;
  const w = approvalWorkspace({ ...c.approvals, goals: c.goals, plans: c.plans, actor: reviewer, aggregationPolicy: c.aggregationPolicy }); assert.equal(w.submissions[0].canDecide, false);
});
test("historical own-KR proofs survive and weight-only changes invalidate new fingerprints", () => {
  let c = context(); c = workflow(c, "submit"); c.actor = reviewer; c = workflow(c, "decide", { submissionId: "submission", decision: "approve", reason: "", confirmed: true }); c.actor = owner; c = workflow(c, "activate");
  assert.equal(hasApprovedDefinition({ ...c.approvals, goals: c.goals, plans: c.plans, actor: owner }, c.goals[0]), true);
  c = context(); c.goals = saveAggregation(c, "g", body(c, blended)).goals; c = workflow(c, "submit"); c.goals[0].aggregationConfiguration.children[0].weightBps = 5000; c.goals[0].aggregationConfiguration.children[1].weightBps = 5000; c.actor = reviewer;
  assert.equal(approvalWorkspace({ ...c.approvals, goals: c.goals, plans: c.plans, actor: reviewer, aggregationPolicy: c.aggregationPolicy }).submissions[0].canDecide, false);
});
test("shared adapter serializes duplicates, isolates identities and publishes Details/My Goals/Alignment mode", async () => {
  const c = context(), store = storeFor(c), adapter = store.aggregationAdapterForContext(), before = await adapter.get("g", signal());
  const settled = await Promise.allSettled([adapter.save("g", body(c)), adapter.save("g", body(c))]); assert.equal(settled.filter(x => x.status === "fulfilled").length, 1);
  assert.equal((await store.detailAdapterForContext().get("g", signal())).aggregationMode, "children_only");
  assert.equal((await store.myGoalsAdapterForContext().list({ search: "", planId: "", status: "all", page: 1, limit: 6 }, signal())).goals.find(g => g.id === "g").aggregationMode, "children_only");
  assert.equal((await store.alignmentAdapterForContext().get("p", signal())).goals.find(g => g.id === "g").aggregationMode, "children_only");
  before.children[0].title = "Tampered"; assert.equal((await adapter.get("g", signal())).children[0].title, "Backend outcome");
  store.setContext("new-context", reviewer); await assert.rejects(adapter.get("g", signal())); await assert.rejects(adapter.save("g", body(c)));
});
test("response validation rejects missing versions, dishonest capabilities, hidden children and over-limit data", () => {
  const v = aggregationView(context(), "g");
  for (const change of [x => x.version = null, x => x.checkInRevision = 1, x => x.children.push(x.children[0]), x => x.ownProgress.reported = NaN, x => x.current = childOnly]) { const bad = structuredClone(v); change(bad); assert.throws(() => verifyView(bad, "g")); }
  const c = context(); c.goals.push(...Array.from({ length: 2000 }, (_, i) => ({ ...children[0], id: `extra-${i}` }))); assert.throws(() => aggregationView(c, "g"), /supported limit/);
});
test("retained dependency guards recognize configured active/completed parents", () => {
  const goals = [{ ...parent, status: "active", approval: "approved", aggregationMode: "children_only", aggregationConfiguration: childOnly }, ...children];
  assert.equal(hasContributionDependency(goals, "a"), true); goals[0].status = "completed"; assert.equal(hasContributionDependency(goals, "a"), true); goals[0].status = "draft"; assert.equal(hasContributionDependency(goals, "a"), false);
});
test("actual React form renders all modes, dual progress, exact shares, cancellation and read-only controls", () => {
  const { default: Form } = load("aggregation-form.tsx"), v = aggregationView(context(), "g");
  const html = renderToStaticMarkup(React.createElement(Form, { view: v, adapter: {}, stale: false, isCurrent: () => true, onBack() {}, onReload() {}, onSaved() {} }));
  assert.match(html, /Own Key Results/); assert.match(html, /Children Only/); assert.match(html, /Blended Aggregation/); assert.match(html, /Current own share: 100%/); assert.match(html, /Preview only/);
  const locked = { ...v, canConfigure: false, status: "active", current: blended, currentMode: "blended", children: v.children.map(ch => ({ ...ch, status: ch.id === "b" ? "cancelled" : ch.status })) };
  const readonly = renderToStaticMarkup(React.createElement(Form, { view: locked, adapter: {}, stale: false, isCurrent: () => true, onBack() {}, onReload() {}, onSaved() {} })); assert.match(readonly, /fieldset disabled/); assert.match(readonly, /Cancelled contributor: zero contribution/); assert.match(readonly, /28.8%/);
});

test("inaccessible contributors redact approval snapshots and disable independent review without rewriting history", () => {
  let c = context(); c.goals = saveAggregation(c, "g", body(c)).goals; c = workflow(c, "submit");
  const before = JSON.stringify(c.approvals.state.records[0]); c.aggregationPolicy.grants = c.aggregationPolicy.grants.filter(g => !(g.employeeId === reviewer.employee.id && g.goalId === "b"));
  const w = approvalWorkspace({ ...c.approvals, goals: c.goals, plans: c.plans, actor: reviewer, aggregationPolicy: c.aggregationPolicy });
  assert.equal(w.submissions[0].snapshot.configuration, null); assert.equal(w.submissions[0].canDecide, false); assert.doesNotMatch(JSON.stringify(w), /Frontend outcome/); assert.equal(JSON.stringify(c.approvals.state.records[0]), before);
});

test("withdrawal permits an explicitly versioned draft revision and historical contribution rules stay immutable", () => {
  let c = context(); c.goals = saveAggregation(c, "g", body(c)).goals; c = workflow(c, "submit"); const previous = JSON.stringify(c.approvals.state.records[0]);
  c = workflow(c, "withdraw", { submissionId: "submission" }); c.goals = saveAggregation(c, "g", body(c, blended)).goals;
  assert.equal(c.goals[0].version, 5); assert.equal(c.goals[0].approval, "not_submitted"); assert.equal(JSON.stringify(c.approvals.state.records[0]), previous);
  const next = mutateApproval({ ...c.approvals, goals: c.goals, plans: c.plans, actor: owner, aggregationPolicy: c.aggregationPolicy }, "g", "submit", { expectedVersion: 5, expectedApprovalRevision: c.goals[0].workflow.revision }, () => "revised-submission", "2027-03-15T08:00:00Z");
  assert.equal(next.state.records.length, 2); assert.equal(next.state.records[0].snapshot.configuration.mode, "children_only"); assert.equal(next.state.records[1].snapshot.configuration.mode, "blended");
});

test("UI06 prepares own KRs in a children-only draft before an explicit blended revision", async () => {
  const c = context(); c.goals[0].keyResults = []; c.goals = saveAggregation(c, "g", body(c)).goals;
  const store = storeFor(c), detail = store.detailAdapterForContext(), v = await detail.get("g", signal()); assert.equal(v.access.addKR, true);
  const added = await detail.add("g", { title: "Own outcome", type: "increase", baseline: 0, target: 10, unit: "APIs", evidenceRequired: false, expectedVersion: 4 });
  assert.equal(added.version, 5); assert.equal(added.aggregationMode, "children_only");
  const current = await store.aggregationAdapterForContext().get("g", signal()); assert.equal(current.ownKRCount, 1);
  const receipt = await store.aggregationAdapterForContext().save("g", { configuration: blended, reason: "Include the new own outcome", confirmed: true, expectedVersion: 5, expectedApprovalRevision: current.approvalRevision, expectedCheckInRevision: 0 }); assert.equal(receipt.version, 6);
});

test("a completed contributing ancestor blocks draft definition changes until coordinated progress is available", () => {
  const c = context(); c.goals[0].scope = "team"; c.goals[0].parentId = "ancestor";
  c.goals.push({ ...parent, id: "ancestor", status: "completed", approval: "approved", aggregationMode: "children_only", aggregationConfiguration: { mode: "children_only", ownShareBps: 0, childShareBps: 10000, children: [{ goalId: "g", weightBps: 10000 }] } });
  assert.equal(aggregationView(c, "g").canConfigure, false); assert.throws(() => saveAggregation(c, "g", body(c)));
});
