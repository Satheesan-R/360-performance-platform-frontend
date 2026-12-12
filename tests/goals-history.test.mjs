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
const load = modules(), { createPrototypePlanStore } = load("prototype-plans.ts"), { mutateApproval } = load("prototype-approvals.ts"), { appendCheckIn } = load("prototype-check-ins.ts"), { decideVerification } = load("prototype-verification.ts"), { completionWorkspace, mutateCompletion } = load("prototype-completion.ts"), { requestBody, decisionBody } = load("completion-validation.ts");
const { appendHistory, historyOptions, historyPage } = load("prototype-history.ts"), utils = load("history-utils.ts");
const baseSource = fs.readFileSync("tests/goals-check-ins.test.mjs", "utf8");
const fixtures = vm.runInNewContext(`(()=>{${baseSource.slice(baseSource.indexOf("const owner ="), baseSource.indexOf("const input ="))};return {context,owner,reviewer,delegate,approvalPolicy,goal,definition,milestone}})()`, { structuredClone, mutateApproval, Date });
const completionSource = fs.readFileSync("tests/goals-completion.test.mjs", "utf8");
const completed = vm.runInNewContext(`(()=>{${completionSource.slice(completionSource.indexOf("const { owner, reviewer, delegate, approvalPolicy }"), completionSource.indexOf('test("eligible owner'))};return {context,ready,append,accept,request,decide,tree}})()`, { structuredClone, Date, fixtures, mutateApproval, appendCheckIn, decideVerification, completionWorkspace, mutateCompletion, requestBody, decisionBody });
const { owner, reviewer, delegate, approvalPolicy } = fixtures;
const allFields = ["owner", "actor", "reason", "definition", "measurement", "workflow", "aggregation", "progress", "evidence", "source"];
function policy(ids = ["g"], fields = allFields) { return { grants: [owner, reviewer].flatMap(a => ids.map(goalId => ({ goalId, employeeId: a.employee.id, userId: a.id, metadata: true, fields: [...fields] }))) }; }
function storeFor(c = completed.context(), actor = owner, historyState, patch = {}) {
  let serial = 0;
  const store = createPrototypePlanStore(c.plans, { objectives: c.goals, approvalState: c.approvals.state, approvalPolicy: c.approvals.policy ?? approvalPolicy, checkInPolicy: c.policy, checkInState: c.state, verificationPolicy: c.verificationPolicy, aggregationPolicy: c.aggregationPolicy, completionPolicy: c.completionPolicy, completionState: c.completionState, historyPolicy: policy(c.goals.map(g => g.id)), historyState, businessNow: () => c.now, createId: () => `generated-${++serial}`, ...patch }); store.setContext("fixed", actor); return store;
}
const signal = () => new AbortController().signal;
async function page(store, goalId = "g", q = { limit: 100 }) { return store.historyAdapterForContext("fixed").history(goalId, q, signal()); }
function input(c, key, change = {}) { const g = c.goals[0]; return { goalId: g.id, eventKey: key, correlationId: key, type: "check_in_submitted", category: "measurement", occurredAt: "2027-03-15T08:00:00Z", actorName: "Employee A", before: structuredClone(g), after: structuredClone(g), reason: "Captured comment", measurement: { krTitle: "Complete APIs", actual: 8, baseline: 0, target: 10, unit: "APIs", sequence: 2, correctsSequence: null, status: "pending" }, ...change }; }
function recordedContext(count = 42) {
  const c = completed.ready(); let state = { events: [], coverage: {} };
  for (let i = 1; i <= count; i++) state = appendHistory(state, [input(c, `op-${i}`, { occurredAt: new Date(Date.UTC(2027, 2, i)).toISOString() })], c.goals);
  return { ...c, history: state };
}
function readContext(c, patch = {}) { return { goals: c.goals, plans: c.plans, actor: owner, state: c.history, policy: policy(c.goals.map(g => g.id)), canReadSource: () => true, ...patch }; }

test("no legacy backfill; explicit history grants and metadata access are required", async () => {
  const c = completed.ready(), store = storeFor(c), p = await page(store); assert.equal(p.coverage, "unknown"); assert.equal(p.events.length, 0); assert.equal(p.snapshotThrough, 0);
  const empty = storeFor(c, owner, undefined, { historyPolicy: undefined }); assert.equal((await empty.historyAdapterForContext("fixed").options(signal())).available, false);
  await assert.rejects(page(empty)); const wrong = storeFor(c, owner, undefined, { historyPolicy: { grants: [{ ...policy().grants[0], metadata: false }] } }); assert.equal((await wrong.historyAdapterForContext("fixed").options(signal())).goals.length, 0);
});
test("new Goal creation and KR definitions capture complete history without changing business behavior", async () => {
  const c = completed.context(), store = storeFor(c, owner, undefined, { historyPolicy: policy(["generated-1"]), objectives: [] });
  const created = await store.objectiveCreateAdapter.create({ mode: "propose", planId: "p", scope: "individual", title: "New personal outcome", description: "Creation description", parentId: "", standaloneReason: "Independent priority" });
  let p = await page(store, created.id); assert.equal(p.coverage, "complete"); assert.equal(p.events[0].type, "goal_created"); assert.equal(p.events[0].definition.title, "New personal outcome"); assert.equal(p.events[0].progress.before.reported, null); assert.equal(p.events[0].progress.after.reported, 0); assert.equal(p.events[0].progress.after.verified, null);
  const { id: _id, ...definition } = fixtures.definition; void _id;
  const write = { title: definition.title, type: definition.type, baseline: definition.baseline, target: definition.target, unit: definition.unit, evidenceRequired: definition.evidenceRequired, expectedVersion: 1 };
  await store.detailAdapterForContext("fixed", true).add(created.id, write); p = await page(store, created.id); assert.equal(p.events[0].measurement.status, null); assert.equal(p.events[0].measurement.actual, null); assert.equal(p.events[0].version, 2); assert.equal(p.events[1].version, 1);
  const old = JSON.stringify(p.events[0]); await store.detailAdapterForContext("fixed", true).edit(created.id, "generated-2", { ...write, target: 20, expectedVersion: 2 }); p = await page(store, created.id); assert.equal(JSON.stringify(p.events[1]), old); assert.equal(p.events[0].measurement.target, 20);
});
test("check-in capture keeps original pending status, correction reference and event-time progress", async () => {
  const c = completed.context(), store = storeFor(c), adapter = store.checkInAdapterForContext("fixed");
  const first = await adapter.submit("g", "k", { actual: 8, comment: "Original measurement", evidenceLinks: ["https://example.com/original"], expectedVersion: 1, expectedApprovalRevision: 3, expectedCheckInRevision: 0 });
  const original = (await page(store)).events[0]; assert.equal(original.measurement.status, "pending"); assert.equal(original.progress.after.reported, 40); assert.equal(original.progress.after.verified, null);
  await adapter.submit("g", "k", { actual: 9, comment: "Correction reason", evidenceLinks: ["https://example.com/correction"], correctsId: first.record.id, expectedVersion: 1, expectedApprovalRevision: 3, expectedCheckInRevision: 1 });
  const p = await page(store); assert.equal(p.coverage, "partial"); assert.equal(p.events[0].type, "check_in_corrected"); assert.equal(p.events[0].measurement.correctsSequence, 1); assert.equal(p.events[0].progress.before.reported, 40); assert.equal(p.events[0].progress.after.reported, 45); assert.equal(JSON.stringify(p.events[1]), JSON.stringify(original));
});
test("verification rejection is a separate immutable event with the rejected raw actual", async () => {
  let c = completed.accept(completed.append(completed.context(), "k", 6)); c = completed.append(c, "k", 8);
  const store = storeFor(c, reviewer), r = c.state.records.at(-1);
  await store.verificationAdapterForContext("fixed").decide("g", "k", r.id, { decision: "rejected", reason: "Eight APIs not established", confirmed: true, expectedVersion: 1, expectedApprovalRevision: 3, expectedCheckInRevision: 3, expectedSequence: 2 });
  const e = (await page(store)).events[0]; assert.equal(e.type, "verification_rejected"); assert.equal(e.measurement.actual, 8); assert.equal(e.measurement.status, "rejected"); assert.equal(e.progress.before.reported, 40); assert.equal(e.progress.after.reported, 30); assert.equal(e.progress.after.verified, 30); assert.equal(e.actorName, "Independent verifier");
});
test("approval submission, independent decision and activation retain exact source references", async () => {
  const c = completed.context(); c.goals = [{ ...structuredClone(fixtures.goal), completion: { revision: 0, currentRequestId: null, completedAt: null, confirmedCompletionId: null } }]; c.approvals.state = { records: [], events: [] };
  const store = storeFor(c), a = store.approvalAdapterForContext("fixed"); await a.mutate("g", "submit", { expectedVersion: 1, expectedApprovalRevision: 0 });
  const p = await page(store); assert.equal(p.events[0].type, "approval_submitted"); assert.equal(p.events[0].workflow.to, "pending"); assert.equal(p.events[0].source.kind, "approval");
  const approved = completed.context(); approved.goals[0].status = "draft"; approved.goals[0].workflow.revision = 2; approved.approvals.state.events = approved.approvals.state.events.filter(e => e.status !== "activated");
  const activeStore = storeFor(approved); await activeStore.approvalAdapterForContext("fixed").mutate("g", "activate", { expectedVersion: 1, expectedApprovalRevision: 2 });
  const e = (await page(activeStore)).events[0]; assert.equal(e.category, "lifecycle"); assert.equal(e.workflow.from, "draft"); assert.equal(e.workflow.to, "active"); assert.equal(e.source.id, approved.approvals.state.records[0].id);
});
test("completion request/decision recording preserves source history and records affected parents", async () => {
  const c = completed.ready(), store = storeFor(c), g = (await store.completionAdapterForContext("fixed").load(signal())).goals[0]; await store.completionAdapterForContext("fixed").request("g", requestBody(g, "Review verified proof"));
  const e = (await page(store)).events[0]; assert.equal(e.type, "completion_requested"); assert.equal(e.source.kind, "completion"); assert.equal(e.completionRevision, 1); assert.equal(e.progress.after.reported, 100); assert.equal(store.getObjectives()[0].status, "active");
  const pending = completed.request(completed.ready()), reviewerStore = storeFor(pending, reviewer), adapter = reviewerStore.completionAdapterForContext("fixed"), r = (await adapter.load(signal())).requests[0]; await adapter.decide("g", r.id, decisionBody(r, "confirmed", "Independent proof reviewed"));
  const confirmed = (await page(reviewerStore)).events[0]; assert.equal(confirmed.type, "completion_confirmed"); assert.equal(confirmed.workflow.to, "completed"); assert.equal(confirmed.completionRevision, 2);
});
test("snapshot pagination holds its high-water through new writes and rejects changed cursor context", async () => {
  const c = recordedContext(), store = storeFor(c, owner, c.history), a = store.historyAdapterForContext("fixed"), first = await a.history("g", { limit: 20 }, signal());
  assert.equal(first.events.length, 20); assert.equal(first.events[0].sequence, 42); assert.equal(first.nextBeforeSequence, 23);
  const body = { actual: 11, comment: "New arrival", evidenceLinks: ["https://example.com/new"], expectedVersion: 1, expectedApprovalRevision: 3, expectedCheckInRevision: 4 }; await store.checkInAdapterForContext("fixed").submit("g", "k", body);
  const q = { limit: 20, beforeSequence: first.nextBeforeSequence, snapshotThrough: first.snapshotThrough }, second = await a.history("g", q, signal()); assert.equal(second.snapshotThrough, 42); assert.equal(second.events[0].sequence, 22); assert.equal(utils.mergePage(first.events, second, "g", 42, q).length, 40);
  await assert.rejects(a.history("g", { ...q, category: "verification" }, signal())); await assert.rejects(a.history("g", { ...q, limit: 21 }, signal())); await assert.rejects(a.history("g", { ...q, snapshotThrough: 43 }, signal())); assert.equal((await a.history("g", { limit: 20 }, signal())).snapshotThrough, 43);
});
test("inclusive UTC filters handle offsets, midnight, leap days and invalid intervals", () => {
  const c = recordedContext(0); c.history = appendHistory(c.history, [input(c, "a", { occurredAt: "2027-03-02T00:30:00+05:30" }), input(c, "b", { occurredAt: "2027-03-02T00:00:00Z" }), input(c, "c", { occurredAt: "2027-03-02T23:59:59.999Z" }), input(c, "d", { occurredAt: "2027-03-03T00:00:00Z" })], c.goals);
  const p = historyPage(readContext(c), "g", { limit: 20, from: "2027-03-02", to: "2027-03-02" }); assert.equal(p.events.length, 2); assert.deepEqual(Array.from(p.events, e => e.sequence), [3, 2]);
  assert.equal(utils.validDay("2028-02-29"), true); assert.equal(utils.validDay("2027-02-29"), false); assert.throws(() => utils.queryFor({ category: "all", from: "2027-03-03", to: "2027-03-02" }));
  for (const q of [{ limit: 0 }, { limit: 101 }, { limit: 20, category: "all" }, { limit: 20, beforeSequence: 2 }, { limit: 20, snapshotThrough: 2 }, { limit: 20, actorId: "override" }]) assert.throws(() => utils.validateQuery(q));
});
test("Goal option filters use only authorized visible owner fields and literal text", () => {
  const c = recordedContext(1), context = readContext(c), o = historyOptions(context); assert.equal(utils.goalOptions(o.goals, "p", "individual", "employee a").length, 1); assert.equal(utils.goalOptions(o.goals, "", "", ".*").length, 0);
  context.policy = policy(["g"], allFields.filter(f => f !== "owner")); const redacted = historyOptions(context); assert.equal(redacted.goals[0].ownerName, null); assert.equal(utils.goalOptions(redacted.goals, "", "", "employee a").length, 0);
});
test("field visibility redacts actor, reason, evidence, raw measurements and source links", () => {
  const c = recordedContext(0); c.history = appendHistory(c.history, [input(c, "private", { source: { kind: "completion", id: "private-source" }, evidenceLinks: ["https://example.com/private"], definition: true })], c.goals);
  const p = historyPage(readContext(c, { policy: policy(["g"], ["owner", "progress"]) }), "g", { limit: 20 }), e = p.events[0];
  assert.equal(e.restricted, true); assert.equal(e.actorName, null); assert.equal(e.measurement, null); assert.equal(e.reason, null); assert.equal(e.source, null); assert.equal(e.evidenceLinks.length, 0); assert.doesNotMatch(JSON.stringify(e), /private-source|example.com|Captured comment/);
  assert.equal(historyPage(readContext(c, { canReadSource: () => false }), "g", { limit: 20 }).events[0].source, null);
});
test("unsafe evidence is withheld without changing the preserved source measurement", () => {
  const c = recordedContext(0), links = ["javascript:alert(1)", "http://example.com", "https://u:p@example.com", "https://example.com/report"];
  c.history = appendHistory(c.history, [input(c, "evidence", { evidenceLinks: links })], c.goals); const e = historyPage(readContext(c), "g", { limit: 20 }).events[0]; assert.equal(e.evidenceLinks.length, 1); assert.equal(e.restricted, true); assert.equal(links.length, 4);
});
test("recorded progress and event status never follow current Goal or source changes", () => {
  const c = recordedContext(1), original = JSON.stringify(c.history); c.goals[0].reportedProgress = 2; c.goals[0].verifiedProgress = 1; c.state.records[0].actual = 1; c.state.records[0].status = "rejected";
  const e = historyPage(readContext(c), "g", { limit: 20 }).events[0]; assert.equal(e.measurement.actual, 8); assert.equal(e.measurement.status, "pending"); assert.equal(e.progress.after.reported, 100); assert.equal(JSON.stringify(c.history), original); assert.equal(utils.format(null), "Unavailable"); assert.equal(utils.format(0), "0%");
});
test("invalid history prevents a business commit and later subscriber errors cannot undo success", async () => {
  const c = completed.context(), broken = { events: [], coverage: { g: "invented" } }, store = storeFor(c, owner, broken), adapter = store.checkInAdapterForContext("fixed"), input = { actual: 8, comment: "Keep input", evidenceLinks: ["https://example.com/evidence"], expectedVersion: 1, expectedApprovalRevision: 3, expectedCheckInRevision: 0 }, before = JSON.stringify(store.getObjectives());
  await assert.rejects(adapter.submit("g", "k", input), e => e.confirmedRejected === true); assert.equal(JSON.stringify(store.getObjectives()), before);
  const healthy = storeFor(c); healthy.subscribe(() => { throw Error("Subscriber failed"); }); const saved = await healthy.checkInAdapterForContext("fixed").submit("g", "k", input); assert.equal(saved.record.actual, 8); assert.equal((await page(healthy)).events.length, 1);
});
test("identity reset aborts stale reads and prevents old adapters from exposing records", async () => {
  const c = recordedContext(3), store = storeFor(c, owner, c.history), a = store.historyAdapterForContext("fixed"), pending = a.history("g", { limit: 2 }, signal()); store.setContext("other", delegate); await assert.rejects(pending); await assert.rejects(a.options(signal())); assert.equal((await store.historyAdapterForContext("other").options(signal())).goals.length, 0);
  const abort = new AbortController(); abort.abort(); await assert.rejects(store.historyAdapterForContext("other").options(abort.signal));
});
test("page validation rejects duplicate/order/context/filter mismatches and never calls loaded pages a total", () => {
  const c = recordedContext(4), p = historyPage(readContext(c), "g", { limit: 2 });
  for (const changed of [{ ...p, goal: { ...p.goal, id: "other" } }, { ...p, snapshotThrough: -1 }, { ...p, events: [...p.events].reverse() }, { ...p, events: [p.events[0], p.events[0]] }, { ...p, nextBeforeSequence: 2 }, { ...p, coverage: "guessed" }]) assert.throws(() => utils.mergePage([], changed, "g", undefined, { limit: 2 }));
  assert.throws(() => utils.mergePage([], p, "g", 10)); assert.throws(() => utils.mergePage([], p, "g", undefined, { limit: 2, category: "approval" }));
  const component = fs.readFileSync("components/goals/progress-history.tsx", "utf8"); assert.match(component, /events loaded/); assert.doesNotMatch(component, /snapshotThrough\}.*total|events.length.*total/);
});
test("actual event detail is read-only, safe, preserves zero/null and has no demo controls", () => {
  const c = recordedContext(0); c.history = appendHistory(c.history, [input(c, "render", { evidenceLinks: ["https://example.com/report"], measurement: { ...input(c, "x").measurement, status: "rejected", correctsSequence: 1 }, after: { ...c.goals[0], reportedProgress: 0, verifiedProgress: null } })], c.goals);
  const e = historyPage(readContext(c), "g", { limit: 20 }).events[0], html = renderToStaticMarkup(React.createElement(load("history-detail.tsx").default, { event: e }));
  assert.match(html, /noopener noreferrer/); assert.match(html, /Corrects measurement #1/); assert.match(html, /rejected/); assert.match(html, /0%/); assert.match(html, /Unavailable/); assert.doesNotMatch(html, /<button[^>]*>Submit|Delete history|Edit history|Demo identity|Reset demo/);
});
test("aggregation saves record exact weights and labels without replacing historical snapshots", async () => {
  const source = fs.readFileSync("tests/goals-aggregation.test.mjs", "utf8"), fixture = vm.runInNewContext(`(()=>{${source.slice(source.indexOf("const owner ="), source.indexOf("function body("))};return {context,owner,blended,childOnly}})()`, { structuredClone, Date });
  const c = fixture.context(), actor = fixture.owner, store = storeFor({ ...c, completionState: { records: [], events: [] } }, actor, undefined, { approvalPolicy: c.approvals.policy, historyPolicy: { grants: c.goals.map(g => ({ goalId: g.id, employeeId: actor.employee.id, userId: actor.id, metadata: true, fields: allFields })) } });
  await store.aggregationAdapterForContext("fixed").save("g", { configuration: fixture.blended, reason: "Use exact agreed weights", confirmed: true, expectedVersion: 3, expectedApprovalRevision: 0, expectedCheckInRevision: 0 });
  const e = (await page(store)).events[0]; assert.equal(e.type, "aggregation_changed"); assert.equal(e.aggregation.ownShareBps, 4000); assert.equal(e.aggregation.contributors[0].title, "Backend outcome"); assert.equal(e.aggregation.contributors[0].weightBps, 6000); assert.equal(e.progress.after.reported, 0);
  await store.aggregationAdapterForContext("fixed").save("g", { configuration: fixture.childOnly, reason: "Use selected children only", confirmed: true, expectedVersion: 4, expectedApprovalRevision: 1, expectedCheckInRevision: 0 });
  const next = await page(store); assert.equal(JSON.stringify(next.events[1]), JSON.stringify(e)); assert.equal(next.events[0].aggregation.ownShareBps, 0);
});
test("child-triggered parent recalculation is recorded atomically without disclosing child context", async () => {
  const c = completed.tree(), child = c.goals.find(g => g.id === "g"), request = c.completionState.records.find(r => r.goalId === "g");
  child.status = "active"; child.completion = { revision: 1, currentRequestId: request.id, confirmedCompletionId: null, completedAt: null }; c.completionState.events = [];
  c.goals.find(g => g.id === "parent").reportedProgress = 12; c.goals.find(g => g.id === "parent").verifiedProgress = 10;
  const store = storeFor(c, reviewer), adapter = store.completionAdapterForContext("fixed"), row = (await adapter.load(signal())).requests.find(r => r.id === request.id);
  assert.equal(row.canConfirm, true); await adapter.decide("g", row.id, decisionBody(row, "confirmed", "Independent child proof reviewed"));
  const root = (await page(store, "g")).events[0], parent = (await page(store, "parent")).events[0]; assert.equal(root.type, "completion_confirmed"); assert.equal(parent.type, "progress_recalculated"); assert.equal(parent.sequence, 1); assert.equal(parent.progress.before.reported, 12); assert.equal(parent.progress.before.verified, 10); assert.equal(parent.progress.after.reported, 100); assert.equal(parent.actorName, "System"); assert.doesNotMatch(JSON.stringify(parent), /Reliable APIs|correlationId|eventKey|owner-user/);
});
test("new events remain immutable and duplicate source operations cannot be recorded twice", () => {
  const c = recordedContext(1), original = JSON.stringify(c.history); assert.throws(() => appendHistory(c.history, [input(c, "op-1")], c.goals)); assert.equal(JSON.stringify(c.history), original);
  const next = appendHistory(c.history, [input(c, "later", { occurredAt: "2026-01-01T00:00:00Z", type: "verification_rejected", category: "verification" })], c.goals);
  assert.equal(historyPage(readContext({ ...c, history: next }), "g", { limit: 20 }).events[0].type, "verification_rejected"); assert.equal(next.events[0].occurredAt, c.history.events[0].occurredAt);
});
test("inaccessible contributors are withheld even when parent aggregation fields are authorized", () => {
  const c = recordedContext(0); c.goals[0].scope = "organization"; c.goals.push({ ...c.goals[0], id: "private-child", title: "Secret child outcome", scope: "team", parentId: "g", ownerId: "other-owner" });
  c.history = appendHistory(c.history, [input(c, "weights", { type: "aggregation_changed", category: "aggregation", configuration: { mode: "children_only", ownShareBps: 0, childShareBps: 10000, children: [{ goalId: "private-child", weightBps: 10000 }] } })], c.goals);
  const e = historyPage(readContext(c, { policy: policy(["g"]) }), "g", { limit: 20 }).events[0]; assert.equal(e.aggregation.mode, "children_only"); assert.equal(e.aggregation.contributors.length, 0); assert.equal(e.restricted, true); assert.doesNotMatch(JSON.stringify(e), /private-child|Secret child outcome/);
});
test("independent approval decisions produce their own event without duplicating the submission", async () => {
  const c = completed.context(), g = { ...structuredClone(fixtures.goal), completion: { revision: 0, currentRequestId: null, completedAt: null, confirmedCompletionId: null } }, a = { goals: [g], plans: c.plans, actor: owner, policy: approvalPolicy, state: { records: [], events: [] } }, next = mutateApproval(a, "g", "submit", { expectedVersion: 1, expectedApprovalRevision: 0 }, () => "submitted-before-recording");
  c.goals = next.goals; c.approvals = { ...a, state: next.state }; const store = storeFor(c, reviewer);
  await store.approvalAdapterForContext("fixed").mutate("g", "decide", { submissionId: "submitted-before-recording", decision: "approve", reason: "Independent target review", confirmed: true, expectedVersion: 1, expectedApprovalRevision: 1 });
  const p = await page(store); assert.equal(p.events.length, 1); assert.equal(p.events[0].type, "approval_approved"); assert.equal(p.events[0].reason, "Independent target review"); assert.equal(p.events[0].approvalRevision, 2); assert.equal(p.events[0].source.id, "submitted-before-recording");
});
test("rejected business mutations cannot append history or advance its boundary", async () => {
  const c = recordedContext(2), store = storeFor(c, owner, c.history), before = await page(store); await assert.rejects(store.checkInAdapterForContext("fixed").submit("g", "k", { actual: 12, comment: "Stale version", evidenceLinks: ["https://example.com/evidence"], expectedVersion: 99, expectedApprovalRevision: 3, expectedCheckInRevision: 4 }));
  const after = await page(store); assert.equal(JSON.stringify(after), JSON.stringify(before));
});
