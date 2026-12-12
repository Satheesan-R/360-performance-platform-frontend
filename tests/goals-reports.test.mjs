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
      exports, structuredClone, TextEncoder, URL, URLSearchParams, AbortController, Blob, crypto: { randomUUID },
      require(n) { if (n === "react") return React; if (n === "next/link") return { default: ({ children, ...props }) => React.createElement("a", props, children) }; if (n.endsWith(".css")) return { default: new Proxy({}, { get: (_, k) => String(k) }) }; if (n.startsWith("./")) return load(`${n}.${fs.existsSync(path.resolve(root, n + ".ts")) ? "ts" : "tsx"}`); return require(n); },
    }, { filename: p }); return exports;
  } return load;
}
const load = modules(), { createPrototypePlanStore } = load("prototype-plans.ts"), utils = load("reports-utils.ts");
const actor = { id: "report-user", role: "hr", employee: { id: "emp_hr", label: "Report HR", departmentIds: [], teamIds: [] } };
const plan = { id: "p", title: "Delivery", description: "Delivery Plan", status: "active", canViewDetails: true, approvalRequired: true, version: 1, visibleObjectives: 9, startDate: "2027-01-01", endDate: "2027-12-31", graceDays: 0 };
const reportPolicy = { exportGrants: [{ userId: actor.id, employeeId: actor.employee.id }] };
function goal(id, patch = {}) { return { id, title: `Goal ${id}`, description: "Authorized outcome", planId: "p", planTitle: "Delivery", scope: "individual", ownerId: "emp_hr", ownerName: "Report HR", status: "active", approval: "approved", canViewDetails: true, reportedProgress: 50, verifiedProgress: 40, parentId: null, departmentId: null, teamId: null, ...patch }; }
function population() {
  return [goal("1", { scope: "organization", reportedProgress: 58.5, verifiedProgress: 57 }), goal("2", { scope: "department", departmentId: "dep_eng", reportedProgress: 57.5, verifiedProgress: 55 }),
    goal("3", { scope: "team", teamId: "team_backend", reportedProgress: 55, verifiedProgress: 50 }), goal("4", { reportedProgress: 40, verifiedProgress: 30 }), goal("5", { status: "draft", reportedProgress: 0, verifiedProgress: null }),
    goal("6", { status: "completed", reportedProgress: 100, verifiedProgress: 100 }), goal("7", { scope: "team", teamId: "team_backend", reportedProgress: 50, verifiedProgress: 40 }), goal("8", { status: "cancelled", reportedProgress: 20, verifiedProgress: 10 }),
    goal("9", { scope: "department", departmentId: "dep_eng", reportedProgress: 65, verifiedProgress: null })];
}
function reportStore(patch = {}, user = actor) { const store = createPrototypePlanStore([plan], { objectives: population(), reportPolicy, businessNow: () => new Date("2027-03-15T08:00:00Z"), ...patch }); store.setContext("fixed", user); return store; }
const signal = () => new AbortController().signal;
async function report(store = reportStore(), query = utils.defaults) { return store.reportAdapterForContext("fixed").get({ ...query }, signal()); }

test("all lifecycle counts and active/completed means have independent denominators", async () => {
  const r = await report(); assert.equal(r.summary.total, 9); assert.equal(r.summary.active, 6); assert.equal(r.summary.completed, 1); assert.equal(r.summary.draft, 1); assert.equal(r.summary.cancelled, 1);
  assert.equal(r.summary.reported.available, 7); assert.equal(r.summary.verified.available, 6); assert.equal(r.summary.reported.eligible, 7); assert.equal(utils.fmt(r.summary.reported.average), "60.86%"); assert.equal(utils.fmt(r.summary.verified.average), "55.33%"); assert.equal(utils.fmt(r.summary.completionRate), "14.29%");
});
test("scope and group summaries describe the same filtered cohort", async () => {
  const r = await report(reportStore(), { ...utils.defaults, scope: "individual" }); assert.equal(r.summary.total, 4); assert.equal(r.summary.completionRate, 50); assert.equal(r.summary.reported.average, 70); assert.equal(r.summary.verified.average, 65);
  assert.equal(r.scopes.reduce((n, g) => n + g.summary.total, 0), 4); assert.equal(r.departments.reduce((n, g) => n + g.summary.total, 0), 4); assert.equal(r.teams.reduce((n, g) => n + g.summary.total, 0), 4);
});
test("zero values remain available; empty and draft-only denominators are unavailable", async () => {
  const s = reportStore({ objectives: [goal("zero", { reportedProgress: 0, verifiedProgress: 0 }), goal("null", { reportedProgress: null, verifiedProgress: null })] });
  const r = await report(s); assert.equal(r.summary.reported.average, 0); assert.equal(r.summary.verified.available, 1); assert.equal(r.summary.verified.eligible, 2); assert.equal(utils.fmt(null), "Unavailable"); assert.equal(utils.fmt(0), "0%");
  for (const query of [{ ...utils.defaults, search: "absent" }, { ...utils.defaults, status: "draft" }]) { const v = await report(reportStore(), query); assert.equal(v.summary.reported.average, null); assert.equal(v.summary.completionRate, null); }
});
test("active at 100 percent is active and equal percentages do not prove completeness", async () => {
  const r = await report(reportStore({ objectives: [goal("equal", { reportedProgress: 100, verifiedProgress: 100, unverified: false })] }));
  assert.equal(r.summary.completed, 0); assert.equal(r.summary.completionRate, 0); assert.equal(r.rows[0].verificationIncomplete, null); assert.equal(r.summary.verificationUnknown, 1);
});
test("department/team grouping uses explicit Goal context, never owner or alignment", async () => {
  const r = await report(); assert.equal(r.teams.find(g => g.id === "team_backend").summary.total, 2); assert.equal(r.departments.find(g => g.id === "dep_eng").summary.total, 2);
  assert.equal(r.departments.find(g => g.id === null).summary.total, 7); assert.equal(r.rows.find(g => g.id === "4").team, null);
  const filtered = await report(reportStore(), { ...utils.defaults, teamId: "team_backend" }); assert.equal(filtered.summary.total, 2);
});
test("options are authorized before filters and search is literal and conjunctive", async () => {
  const s = reportStore(); const r = await report(s, { ...utils.defaults, scope: "team", search: "GOAL 3", planId: "p", teamId: "team_backend" }); assert.equal(r.rows.length, 1); assert.equal(r.options.departments.length, 1);
  assert.equal((await report(s, { ...utils.defaults, search: ".*" })).summary.total, 0);
  assert.equal((await report(s, { ...utils.defaults, search: "report hr" })).summary.total, 9);
});
test("field restrictions apply before options, search, summaries and CSV", async () => {
  const fields = { exportGrants: reportPolicy.exportGrants, fieldGrants: [{ goalId: "1", userId: actor.id, employeeId: actor.employee.id, fields: [] }] };
  const s = reportStore({ objectives: [goal("1", { ownerName: "Hidden owner", departmentId: "dep_eng", teamId: "team_backend" })], reportPolicy: fields });
  const r = await report(s); assert.equal(r.rows[0].ownerName, null); assert.equal(r.rows[0].reportedProgress, null); assert.equal(r.options.departments.length, 0); assert.equal(r.options.teams.length, 0);
  assert.equal((await report(s, { ...utils.defaults, search: "Hidden" })).summary.total, 0); assert.doesNotMatch(utils.csvFor(r), /Hidden owner|Engineering|Backend/);
});
test("four personal Goal roles retain ownership scope without broad HR access", async () => {
  for (const role of ["employee", "department_manager", "tech_lead", "hr"]) {
    const user = { ...actor, role, employee: { ...actor.employee, id: "emp_a" } }, s = reportStore({ objectives: [goal("own", { ownerId: "emp_a" }), goal("other", { ownerId: "emp_b" })] }, user);
    const r = await report(s); assert.equal(r.summary.total, role === "hr" ? 2 : 1); assert.equal(r.canExport, false);
  }
  await assert.rejects(report(reportStore({}, { ...actor, employee: null })), e => e.code === "FORBIDDEN");
});
test("details and history actions remain independent capabilities", async () => {
  const r = await report(); assert.equal(r.rows[0].canViewDetails, true); assert.equal(r.rows[0].canViewHistory, false);
  const historyPolicy = { grants: [{ goalId: "1", employeeId: actor.employee.id, userId: actor.id, metadata: true, fields: [] }] };
  const v = await report(reportStore({ historyPolicy })); assert.equal(v.rows.find(g => g.id === "1").canViewHistory, true); assert.equal(v.rows.find(g => g.id === "2").canViewHistory, false);
});
test("inaccessible Goals and Plans never enter reports or options", async () => {
  const r = await report(reportStore({ objectives: [goal("visible"), goal("hidden", { canViewDetails: false }), goal("missing-plan", { planId: "private" })] })); assert.equal(r.summary.total, 1);
  await assert.rejects(report(reportStore(), { ...utils.defaults, planId: "private" }), e => e.code === "UNAVAILABLE");
  await assert.rejects(report(reportStore(), { ...utils.defaults, teamId: "unknown" }), e => e.code === "UNAVAILABLE");
});
test("report and export require current identity, and already-aborted reads reject", async () => {
  const s = reportStore(), adapter = s.reportAdapterForContext("fixed"), c = new AbortController(); c.abort(); await assert.rejects(adapter.get(utils.defaults, c.signal));
  const pending = adapter.get(utils.defaults, signal()); s.setContext("new", { ...actor, id: "other" }); await assert.rejects(pending); await assert.rejects(adapter.get(utils.defaults, signal())); await assert.rejects(adapter.exportCsv(utils.defaults, signal()));
});
test("export permission is independent and default denied", async () => {
  const s = reportStore({ reportPolicy: undefined }), r = await report(s); assert.equal(r.canExport, false); await assert.rejects(s.reportAdapterForContext("fixed").exportCsv(utils.defaults, signal()), e => e.code === "FORBIDDEN");
  assert.throws(() => utils.csvFor(r));
});
test("CSV exports the full applied population rather than a table page", async () => {
  const s = reportStore(), r = await report(s); assert.equal(utils.pageRows(r.rows, 1).length, 8); assert.equal(utils.pageRows(r.rows, 2).length, 1); assert.equal(r.summary.total, 9);
  const csv = await (await s.reportAdapterForContext("fixed").exportCsv(utils.defaults, signal())).text(); assert.equal(csv.split("\r\n").length, 11); assert.match(csv, /Goal 9/); assert.doesNotMatch(csv, /ownerId|userId|https:|evidence|rating/i);
  const filtered = await (await s.reportAdapterForContext("fixed").exportCsv({ ...utils.defaults, scope: "individual" }, signal())).text(); assert.equal(filtered.split("\r\n").length, 6);
});
test("CSV handles formula prefixes, quotes, null and legitimate zero", () => {
  for (const v of ["=SUM(1)", " +cmd", "\t@cmd", "\u0001-cmd", "\rtext"]) assert.equal(utils.csvCell(v).startsWith('"\''), true);
  assert.equal(utils.csvCell('a,"b"'), '"a,""b"""'); assert.equal(utils.csvCell(null), '""'); assert.equal(utils.csvCell(0), '"0"');
});
test("fresh export timestamps and empty export headers follow fresh read semantics", async () => {
  let ticks = 0; const s = reportStore({ businessNow: () => new Date(Date.UTC(2027, 2, 15, 8, 0, ticks++)) }); const r = await report(s);
  const csv = await (await s.reportAdapterForContext("fixed").exportCsv(utils.defaults, signal())).text(); assert.doesNotMatch(csv, new RegExp(r.asOf));
  const empty = await (await s.reportAdapterForContext("fixed").exportCsv({ ...utils.defaults, search: "empty" }, signal())).text(); assert.equal(empty.split("\r\n").length, 2); assert.match(empty, /Report as of UTC/);
});
test("complete population validation rejects off-page corruption, duplicates and overflow", async () => {
  for (const rows of [[...population(), goal("1")], [...population(), goal("bad", { verifiedProgress: NaN })], [...population(), goal("bad", { reportedProgress: 101 })], Array.from({ length: 2001 }, (_, i) => goal(String(i)))]) {
    await assert.rejects(report(reportStore({ objectives: rows })));
  }
});
test("DTO validation rejects wrong query, partial totals, statistics and group mismatches", async () => {
  const r = await report();
  for (const mutate of [v => { v.summary.total--; }, v => { v.summary.reported.average = 10; }, v => { v.scopes.pop(); }, v => { v.departments[0].summary.active++; }, v => { v.rows[8].evidenceLinks = ["private"]; }, v => { v.options.plans = []; }, v => { v.rows[0].canViewDetails = "yes"; }]) {
    const v = structuredClone(r); mutate(v); assert.throws(() => utils.assertReport(v, utils.defaults));
  }
  assert.throws(() => utils.assertReport(r, { ...utils.defaults, scope: "team" }));
});
test("strict filters, bounded pages and query encoding", () => {
  for (const patch of [{ search: "x".repeat(161) }, { status: "pending" }, { scope: ["team"] }, { ownerId: "private" }, { planId: "\nprivate" }]) assert.throws(() => utils.validateQuery({ ...utils.defaults, ...patch }));
  assert.match(utils.queryString({ ...utils.defaults, search: "A & B" }), /search=A\+%26\+B/); assert.throws(() => utils.pageRows([], 0)); assert.throws(() => utils.pageRows([], 1, 2001));
});
test("shared UI05 creation refreshes reports without another store", async () => {
  const user = { ...actor, role: "employee", employee: { ...actor.employee, id: "emp_a" } }, s = reportStore({ objectives: [] }, user);
  assert.equal((await report(s)).summary.total, 0);
  await s.objectiveCreateAdapter.create({ mode: "propose", planId: "p", scope: "individual", title: "New personal outcome", description: "Description", parentId: "", standaloneReason: "Independent priority" });
  const r = await report(s); assert.equal(r.summary.total, 1); assert.equal(r.summary.draft, 1); assert.equal(r.summary.reported.eligible, 0); assert.equal(r.rows[0].verifiedProgress, null);
});
test("trusted own-KR history establishes incomplete/complete without comparing percentages", () => {
  const { mutateApproval } = load("prototype-approvals.ts"), { appendCheckIn } = load("prototype-check-ins.ts"), { decideVerification } = load("prototype-verification.ts"), { reportFor } = load("prototype-reports.ts");
  const source = fs.readFileSync("tests/goals-check-ins.test.mjs", "utf8");
  const fixture = vm.runInNewContext(`(()=>{${source.slice(source.indexOf("const owner ="), source.indexOf("const input ="))};return {context,owner,reviewer}})()`, { structuredClone, Date, mutateApproval });
  let c = fixture.context(); c.verificationPolicy = { assignments: [{ goalId: "g", krId: "k", employeeId: fixture.reviewer.employee.id, userId: fixture.reviewer.id, name: "Reviewer" }, { goalId: "g", krId: "m", employeeId: fixture.reviewer.employee.id, userId: fixture.reviewer.id, name: "Reviewer" }], historyGrants: [], ownProgressOnlyGoalIds: ["g"] };
  const project = () => reportFor({ actor: fixture.owner, goals: c.goals, plans: c.plans, verification: c, asOf: c.now.toISOString(), canViewDetails: () => true, canViewHistory: () => false }, utils.defaults).rows[0];
  assert.equal(project().verificationIncomplete, true);
  for (const krId of ["k", "m"]) {
    c.actor = fixture.owner; c = { ...c, ...appendCheckIn(c, "g", krId, { actual: krId === "k" ? 8 : 0, comment: "Measured", evidenceLinks: ["https://example.com/proof"], expectedVersion: 1, expectedApprovalRevision: 3, expectedCheckInRevision: c.goals[0].checkInRevision }, () => krId) };
    c.actor = fixture.reviewer; const r = c.state.records.at(-1); c = { ...c, ...decideVerification(c, "g", krId, r.id, { decision: "accepted", reason: "Reviewed", confirmed: true, expectedVersion: 1, expectedApprovalRevision: 3, expectedCheckInRevision: c.goals[0].checkInRevision, expectedSequence: r.sequence }) };
  }
  assert.equal(project().verificationIncomplete, false); assert.equal(project().reportedProgress, 40);
});
test("route boundary and initial actual React render contain no demo controls", () => {
  const component = load("progress-reports.tsx").default;
  const html = renderToStaticMarkup(React.createElement(component, { adapter: {}, identityKey: "fixed", onDetails() {}, onHistory() {} })); assert.match(html, /Loading authorized report/); assert.match(html, /Export CSV/); assert.doesNotMatch(html, /Reset demo|identity selector|final rating/i);
  const shell = fs.readFileSync("components/goals/personal-goals-shell.tsx", "utf8"); assert.match(shell, /path === "\/employee\/goals\/progress-reports"/);
});
