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
function modules(overrides = {}) {
  const cache = new Map();
  function load(name) {
    const absolute = path.resolve(root, name);
    if (cache.has(absolute)) return cache.get(absolute);
    const exports = {}; cache.set(absolute, exports);
    vm.runInNewContext(ts.transpileModule(fs.readFileSync(absolute, "utf8"), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, {
      exports, structuredClone, TextEncoder, URL, URLSearchParams, AbortController, crypto: { randomUUID }, ...overrides,
      require(n) { if (n === "react") return overrides.react ?? React; if (n === "next/link") return { default: ({ children, ...props }) => React.createElement("a", props, children) }; if (n.endsWith(".css")) return { default: new Proxy({}, { get: (_, k) => String(k) }) }; if (n.startsWith("./")) return load(`${n}.${fs.existsSync(path.resolve(root, n + ".ts")) ? "ts" : "tsx"}`); return require(n); },
    }, { filename: absolute });
    return exports;
  }
  return load;
}
const load = modules(), { mutateApproval } = load("prototype-approvals.ts"), { appendCheckIn, checkInWorkspace } = load("prototype-check-ins.ts"), { verificationWorkspace, decideVerification } = load("prototype-verification.ts");
const { decisionError, makeInput, decisionRequest, verifyWorkspace, validResult, counts } = load("verification-validation.ts");
const { createPrototypePlanStore } = load("prototype-plans.ts");
// Reuse the real UI09 -> activation -> UI10 setup, without importing its tests.
const setupFile = fs.readFileSync("tests/goals-check-ins.test.mjs", "utf8");
const fixtures = vm.runInNewContext(`(()=>{${setupFile.slice(setupFile.indexOf("const owner ="), setupFile.indexOf("const input ="))};return {context,owner,reviewer,delegate,approvalPolicy,plan,goal,definition,milestone}})()`, { structuredClone, mutateApproval, Date });
const { owner, reviewer, delegate, approvalPolicy } = fixtures;
const verificationPolicy = { assignments: ["k", "m"].map(krId => ({ goalId: "g", krId, employeeId: reviewer.employee.id, userId: reviewer.id, name: "Independent reviewer" })), historyGrants: [owner, reviewer, delegate].map(a => ({ goalId: "g", employeeId: a.employee.id })), ownProgressOnlyGoalIds: ["g"] };
let serial = 0;
function base(initial) { return { ...fixtures.context({}, initial), verificationPolicy: structuredClone(verificationPolicy) }; }
function append(c, actual = 8, patch = {}, krId = "k") {
  const input = { actual, comment: "Exact submitted comment", evidenceLinks: krId === "m" ? [] : ["https://example.com/report"], expectedVersion: c.goals[0].version, expectedApprovalRevision: c.goals[0].workflow.revision, expectedCheckInRevision: c.goals[0].checkInRevision, ...patch };
  return { ...c, ...appendCheckIn({ ...c, actor: owner }, "g", krId, input, () => `record-${++serial}`), actor: reviewer };
}
function pending(c, index = -1) { return verificationWorkspace(c).requests.filter(r => r.status === "pending").at(index); }
function decide(c, decision = "accepted", reason = "", index = -1) { const r = pending(c, index); return { ...c, ...decideVerification(c, "g", r.krId, r.id, makeInput(r, decision, reason)) }; }
function storeFor(c) { const store = createPrototypePlanStore(c.plans, { objectives: c.goals, approvalState: c.approvals.state, approvalPolicy, checkInPolicy: c.policy, checkInState: c.state, verificationPolicy: c.verificationPolicy, businessNow: () => c.now }); store.setContext("fixed-reviewer", reviewer); return store; }
const signal = () => new AbortController().signal;

test("acceptance preserves immutable measurements and commits one audit plus dual progress", () => {
  const c = append(base()), before = structuredClone(c), r = pending(c), next = decide(c);
  assert.equal(next.result.reportedProgress, 40); assert.equal(next.result.verifiedProgress, 40); assert.equal(next.result.krVerifiedProgress, 80);
  assert.equal(next.goals[0].version, 1); assert.equal(next.goals[0].workflow.revision, 3); assert.equal(next.goals[0].checkInRevision, 2); assert.equal(next.goals[0].status, "active");
  assert.equal(JSON.stringify(next.state.records[0]), JSON.stringify({ ...before.state.records[0], status: "accepted" })); assert.equal(c.state.records[0].status, "pending");
  assert.equal(next.state.decisions[0].verifierId, "emp_lead"); assert.equal(next.state.decisions[0].checkInId, r.id); assert.equal(next.goals[0].keyResults[1].unverified, true);
  assert.equal(validResult(next.result, r, makeInput(r, "accepted", "")), true);
});
test("reject latest falls back to prior accepted, retaining correction, comment and evidence", () => {
  let c = decide(append(base(), 6)); c = append(c, 8, { correctsId: c.state.records[0].id, comment: "Correction explanation" });
  const raw = structuredClone(c.state.records[1]), next = decide(c, "rejected", "Evidence does not establish all eight APIs.");
  assert.equal(next.result.reportedProgress, 30); assert.equal(next.result.verifiedProgress, 30);
  assert.equal(JSON.stringify(next.state.records[1]), JSON.stringify({ ...raw, status: "rejected" })); assert.equal(next.state.decisions.length, 2);
  const history = verificationWorkspace(next); assert.equal(counts(history.requests).rejected, 1); assert.equal(counts(history.requests).accepted, 1);
});
test("no accepted or non-rejected measurement yields baseline progress, null actuals and Unverified", () => {
  const next = decide(append(base()), "rejected", "No valid evidence");
  assert.equal(next.result.verifiedProgress, 0); assert.equal(next.result.reportedProgress, 0); assert.equal(next.goals[0].unverified, true);
  assert.equal(next.goals[0].keyResults[0].reportedActual, null); assert.equal(next.goals[0].keyResults[0].verifiedActual, null);
});
test("submission sequence wins over decision time for older acceptance and rejection", () => {
  let c = append(append(base(), 6), 8); c = decide(c); c = decide(c, "accepted");
  assert.equal(c.result.verifiedProgress, 40); assert.equal(c.goals[0].keyResults[0].verifiedActual, 8);
  c = append(append(base(), 6), 8); c = decide(c, "rejected", "Older row rejected", 0);
  assert.equal(c.result.reportedProgress, 40); assert.equal(c.goals[0].keyResults[0].reportedActual, 8);
});
test("new check-in after a decision preserves audit and uses the shared revision", () => {
  let c = decide(append(base(), 6)); c = append(c, 10);
  assert.equal(c.goals[0].checkInRevision, 3); assert.equal(c.goals[0].verifiedProgress, 30); assert.equal(c.goals[0].reportedProgress, 50);
  const w = checkInWorkspace({ ...c, actor: owner }); assert.equal(w.goals[0].decisionCount, 1); assert.equal(w.goals[0].keyResults[0].canCheckIn, true);
  assert.equal(c.state.decisions.length, 1); assert.equal(pending(c).sequence, 2);
});
test("all version/sequence guards, duplicate terminal decisions and forbidden payload fields fail", () => {
  const c = append(base()), r = pending(c), input = makeInput(r, "accepted", "");
  for (const key of ["expectedVersion", "expectedApprovalRevision", "expectedCheckInRevision", "expectedSequence"]) assert.throws(() => decideVerification(c, "g", "k", r.id, { ...input, [key]: input[key] + 1 }));
  for (const field of ["actual", "actorId", "progress", "evidenceLinks", "verifierId"]) assert.throws(() => decideVerification(c, "g", "k", r.id, { ...input, [field]: 1 }));
  const next = decide(c); assert.throws(() => decideVerification(next, "g", "k", r.id, input));
  assert.equal(decisionRequest("g/x", "k/x", "i/x", input).path, "/objectives/g%2Fx/key-results/k%2Fx/check-ins/i%2Fx/decision");
});
test("owner, submitting delegate, same User with another Employee ID and role-only reviewer cannot decide", () => {
  let c = append(base());
  for (const actor of [owner, delegate, { ...reviewer, id: owner.id }]) {
    const altered = { ...c, actor, verificationPolicy: { ...verificationPolicy, assignments: [{ goalId: "g", krId: "k", employeeId: actor.employee.id, userId: actor.id, name: "Reviewer" }] } };
    if (actor === delegate) altered.state = { ...c.state, records: [{ ...c.state.records[0], actorEmployeeId: delegate.employee.id, actorUserId: delegate.id }] };
    assert.equal(verificationWorkspace(altered).requests[0].canVerify, false);
  }
  assert.equal(verificationWorkspace({ ...c, verificationPolicy: undefined }).available, false);
  assert.equal(verificationWorkspace({ ...c, actor: { ...reviewer, employee: { ...reviewer.employee, id: "unknown" } } }).requests.length, 0);
});
test("reason, confirmation and evidence validation block acceptance while unsafe historical links allow rejection", () => {
  const c = append(base()), r = pending(c);
  assert.ok(decisionError(r, reviewer.employee.id, "rejected", " ", true)); assert.ok(decisionError(r, reviewer.employee.id, "accepted", "", false));
  assert.ok(decisionError(r, reviewer.employee.id, "accepted", "x".repeat(1001), true));
  for (const links of [[], ["http://example.com"], ["https://a:b@example.com"], ["javascript:alert(1)"]]) {
    const bad = structuredClone(c); bad.state.records[0].evidenceLinks = links;
    const row = pending(bad); assert.equal(row.canVerify, true); assert.ok(decisionError(row, reviewer.employee.id, "accepted", "", true));
    assert.equal(decide(bad, "rejected", "Unsafe or missing evidence").result.verifiedProgress, 0);
  }
});
test("unknown definitions, approval proof, histories, audit provenance and unsupported aggregation fail closed", () => {
  const c = append(base());
  for (const mutate of [x => delete x.state.records[0].submission, x => x.state.records[0].submission.goalVersion++, x => x.state.records[0].submission.definition.target++, x => x.goals[0].knownCheckInHistory = false, x => x.goals[0].checkInRevision++, x => x.goals[0].aggregationMode = "blended", x => x.verificationPolicy.ownProgressOnlyGoalIds = [], x => x.approvals.state.events = []]) {
    const next = structuredClone(c); mutate(next); assert.equal(pending(next).canVerify, false);
  }
  const next = decide(c); next.state.decisions[0].verifierId = owner.employee.id; const newer = append(next, 9); assert.equal(pending(newer).canVerify, false);
});
test("active Plan allows delayed verification; closed/archived Plans and inactive Goals prohibit it", () => {
  const c = append(base()); c.now = new Date("2028-01-01T00:00:00Z"); assert.equal(decide(c).result.verifiedProgress, 40);
  for (const status of ["closed", "archived", "draft"]) { const next = structuredClone(c); next.plans[0].status = status; assert.equal(pending(next).canVerify, false); }
  for (const status of ["draft", "completed", "cancelled"]) { const next = structuredClone(c); next.goals[0].status = status; assert.equal(pending(next).canVerify, false); }
});
test("milestone/decrease definitions retain raw values and 100 percent never completes a Goal", () => {
  let c = append(base(), 1, {}, "m"); c = decide(c); assert.equal(c.result.krVerifiedProgress, 100); assert.equal(c.goals[0].status, "active");
  const g = { ...fixtures.goal, keyResults: [{ ...fixtures.definition, type: "decrease", baseline: 20, target: 5 }, fixtures.milestone] };
  c = decide(append(base(g), 11)); assert.equal(c.result.krVerifiedProgress, 60);
  c = decide(append(base(), 15)); assert.equal(c.state.records[0].actual, 15); assert.equal(c.result.krVerifiedProgress, 100);
});
test("authorized history and inbox remain separate; complete counts precede filtering", () => {
  let c = append(append(base(), 6), 8); c = decide(c); const w = verificationWorkspace(c);
  assert.deepEqual(JSON.parse(JSON.stringify(counts(w.requests))), { pending: 1, accepted: 1, rejected: 0 });
  assert.equal(verificationWorkspace({ ...c, actor: owner }).requests.length, 1);
  const noHistory = { ...c, verificationPolicy: { ...verificationPolicy, historyGrants: [] } }; assert.equal(verificationWorkspace(noHistory).requests.length, 1);
  assert.equal(verifyWorkspace(w, reviewer.employee.id), w); assert.throws(() => verifyWorkspace(w, owner.employee.id));
});
test("shared store CAS, read cloning, identity reset and subscriber failures preserve atomic outcomes", async () => {
  const c = append(base()), store = storeFor(c), adapter = store.verificationAdapterForContext(), r = (await adapter.list(signal())).requests[0];
  const unsubscribe = store.subscribe(() => { throw Error("Failed subscriber"); });
  const settled = await Promise.allSettled([adapter.decide("g", "k", r.id, makeInput(r, "accepted", "")), adapter.decide("g", "k", r.id, makeInput(r, "rejected", "No evidence"))]);
  assert.equal(settled.filter(x => x.status === "fulfilled").length, 1); assert.equal((await adapter.list(signal())).requests[0].verifiedProgress, 40);
  const w = await adapter.list(signal()); w.requests[0].actual = 999; assert.equal((await adapter.list(signal())).requests[0].actual, 8);
  unsubscribe(); store.setContext("different-identity", owner); await assert.rejects(adapter.list(signal())); await assert.rejects(adapter.decide("g", "k", r.id, makeInput(r, "accepted", "")));
});
test("workspace and receipt validation reject malformed, partial, duplicate and foreign data", () => {
  const c = append(base()), w = verificationWorkspace(c), r = pending(c), next = decide(c), input = makeInput(r, "accepted", "");
  for (const mutate of [x => x.requests.push(x.requests[0]), x => x.requests[0].actual = Infinity, x => x.requests[0].reportedProgress = NaN, x => x.requests[0].approvalRevision = null, x => { x.requests[0].goalVersion = null; x.requests[0].version = null; }, x => x.requests[0].canVerify = true && (x.requests[0].ownerId = reviewer.employee.id), x => x.available = false]) {
    const bad = structuredClone(w); mutate(bad); assert.throws(() => verifyWorkspace(bad, reviewer.employee.id));
  }
  assert.equal(validResult({ ...next.result, checkInRevision: 99 }, r, input), false);
});
test("actual review renders immutable evidence safely and marks known baseline Unverified", () => {
  const { default: Form } = load("verification-review-form.tsx"), c = append(base()), r = pending(c);
  const html = renderToStaticMarkup(React.createElement(Form, { record: { ...r, evidenceLinks: ["javascript:alert(1)", "https://example.com/report"] }, employeeId: reviewer.employee.id, adapter: {}, stale: false, isCurrent: () => true, onClose() {}, onSaved() {}, onBusy() {} }));
  assert.match(html, /Exact submitted comment/); assert.match(html, /noopener noreferrer/); assert.doesNotMatch(html, /href="javascript/); assert.match(html, /not clickable/); assert.match(html, /Goal version 1/);
  const { default: Details } = load("goal-details.tsx"); assert.equal(typeof Details, "function");
  assert.equal(load("overview-utils.ts").verifiedLabel(0, true, "0%"), "0% · Unverified"); assert.equal(load("overview-utils.ts").verifiedLabel(null, true, "Unavailable"), "Unavailable");
});

test("duplicate private record IDs and cross-Goal audit references cannot alter another Goal", () => {
  const c = append(base());
  const duplicate = structuredClone(c); duplicate.state.records.push({ ...duplicate.state.records[0], goalId: "inaccessible" });
  assert.throws(() => verificationWorkspace(duplicate));
  const next = decide(c); next.state.decisions[0].goalId = "inaccessible"; assert.throws(() => verificationWorkspace(next));
});

test("authorized UI01/04/06/07/08/10 projections share verification progress and baseline metadata", async () => {
  const c = decide(append(base()), "rejected", "Not established");
  const store = createPrototypePlanStore(c.plans, { objectives: c.goals, approvalState: c.approvals.state, approvalPolicy, checkInPolicy: c.policy, checkInState: c.state, verificationPolicy: c.verificationPolicy, businessNow: () => c.now });
  store.setContext("fixed-owner-hr", { ...owner, role: "hr" });
  const detail = await store.detailAdapterForContext(undefined, true).get("g", signal());
  const mine = await store.myGoalsAdapterForContext().list({ search: "", planId: "", status: "all", page: 1, limit: 6 }, signal());
  const aligned = await store.alignmentAdapterForContext().get("p", signal());
  const objectives = await store.objectivesAdapter.list({ search: "", planId: "all", scope: "all", status: "all", approval: "all", page: 1, limit: 5 }, signal());
  const checkIns = await store.checkInAdapterForContext().list(signal());
  for (const row of [store.getObjectives()[0], detail, mine.goals[0], aligned.goals[0], objectives.objectives[0], checkIns.goals[0]]) { assert.equal(row.verifiedProgress, 0); assert.equal(row.unverified, true); }
  for (const row of [detail.keyResults[0], mine.goals[0].keyResults[0], checkIns.goals[0].keyResults[0]]) { assert.equal(row.verifiedActual, null); assert.equal(row.unverified, true); }
  const { GoalCard } = load("my-goals.tsx"); const html = renderToStaticMarkup(React.createElement(GoalCard, { goal: mine.goals[0], open: true, toggle() {}, onView() {}, ready: true, prefix: "my-goal" }));
  assert.match(html, /0% · Unverified/); assert.match(html, /Verified actual: Unavailable/);
  const reviewerStore = storeFor(append(base())); assert.equal(reviewerStore.getVerificationSummary(null).count, 1);
});

test("verification caps reject a complete authorized population over 2000 without partial counts", () => {
  const c = append(base()), record = c.state.records[0];
  c.state.records = Array.from({ length: 2001 }, (_, i) => ({ ...record, id: `record-${i}` }));
  assert.throws(() => verificationWorkspace(c), /supported limit/);
});

test("UI12 contribution dependencies lock decisions despite an older own-progress-only grant", () => {
  const c = append(base()); c.goals.push({ ...c.goals[0], id: "aggregate-parent", scope: "organization", status: "active", aggregationMode: "children_only", aggregationConfiguration: { mode: "children_only", ownShareBps: 0, childShareBps: 10000, children: [{ goalId: "g", weightBps: 10000 }] } });
  const row = pending(c); assert.equal(row.canVerify, false); assert.match(row.blocker, /contributing ancestor/); assert.throws(() => decide(c));
});
