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
function mount(props) {
  const state = [], effects = [];
  let si = 0, ei = 0, pending = [], tree, updates = 0;
  const hooks = {
    useId: () => "my-goals-test",
    useState(initial) { const i = si++; if (!(i in state)) state[i] = typeof initial === "function" ? initial() : initial; return [state[i], next => { updates++; state[i] = typeof next === "function" ? next(state[i]) : next; }]; },
    useEffect(callback, deps) { const i = ei++; if (!effects[i] || deps.some((value, j) => value !== effects[i].deps[j])) pending.push(() => { effects[i]?.cleanup?.(); effects[i] = { deps, cleanup: callback() }; }); },
  };
  const Component = modules({ react: hooks })("my-goals.tsx").PersonalWorkspace;
  const app = {
    render(next = {}) { props = { ...props, ...next }; si = ei = 0; tree = Component(props); const callbacks = pending; pending = []; callbacks.forEach(cb => cb()); return app; },
    async settle() { await new Promise(resolve => setImmediate(resolve)); return app.render(); },
    find(predicate) {
      function walk(node) { if (!React.isValidElement(node)) return; if (predicate(node)) return node; for (const child of React.Children.toArray(node.props.children)) { const found = walk(child); if (found) return found; } }
      const found = walk(tree); assert.ok(found, "Expected element was not found"); return found;
    },
    fill(name, value) { app.find(node => node.props.name === name).props.onChange({ target: { value } }); return app.render(); },
    html: () => renderToStaticMarkup(tree),
    button: text => app.find(node => node.type === "button" && node.props.children === text),
    card: id => app.find(node => node.props.goal?.id === id),
    unmount() { effects.forEach(effect => effect.cleanup?.()); },
    get updates() { return updates; },
  };
  return app.render();
}
const load = modules();
const { createPrototypePlanStore } = load("prototype-plans.ts");
const { defaultQuery, validateQuery, verifyPage, summarize, filterOwned, progressLabel, actualLabel } = load("my-goals-utils.ts");
const signal = () => new AbortController().signal;
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const employee = (id = "emp_a") => ({ id, label: `Accountable ${id}`, departmentIds: ["dep_eng"], teamIds: ["team_backend"] });
function storeFor(id = "emp_a", role = "employee", options) {
  const store = createPrototypePlanStore(undefined, options);
  store.setContext(`${role}:test`, { id: "account-id", role, employee: employee(id) });
  return store;
}
const row = (id, patch = {}) => ({ id, title: id, description: "An outcome", planId: "demo-plan", planTitle: "Banking Application Delivery", scope: "individual", ownerId: "emp_a", ownerName: "Employee A",
  status: "active", approval: "approved", reportedProgress: 40, verifiedProgress: 30, canViewDetails: true, parentId: "team", aggregationMode: "own_key_results", ...patch });
const kr = patch => ({ id: "kr", title: "Complete APIs", type: "increase", baseline: 0, target: 10, unit: "APIs", evidenceRequired: true, reportedActual: 8, verifiedActual: 6, reportedProgress: 80, verifiedProgress: 60, hasCheckIns: true, canEdit: false, ...patch });
const props = patch => ({ adapter: storeFor().myGoalsAdapterForContext(), employeeId: "emp_a", identityKey: "employee:test", onView() {}, onPropose() {}, proposalReady: true, detailsReady: true, ...patch });
const query = patch => ({ ...defaultQuery, ...patch });

test("UI 09 adds approval entry and action slots to the existing personal Goal cards", async () => {
  let opens = 0; const app = mount(props({ onApprovals() { opens++; }, approvalActions: id => React.createElement("span", { "data-workflow-goal": id }, "Workflow actions") }));
  await app.settle(); app.button("Goal approvals").props.onClick(); assert.equal(opens, 1);
  const card = app.card("individual"); assert.match(renderToStaticMarkup(card), /data-workflow-goal="individual"/); app.unmount();
});

test("UI 10 reuses My Goals and its expanded KR cards for preselected check-in entry", async () => {
  let opens = 0; const app = mount(props({ onCheckIns() { opens++; }, checkInActions: (goalId, krId) => React.createElement("span", { "data-check-in": `${goalId}:${krId ?? "all"}` }, "Check-in entry") }));
  await app.settle(); app.button("Manual Check-ins").props.onClick(); assert.equal(opens, 1);
  const html = renderToStaticMarkup(app.card("individual")); assert.match(html, /data-check-in="individual:all"/); assert.match(html, /data-check-in="individual:authentication-apis"/); app.unmount();
});

test("query validation allows only personal filters with the specified bounds", () => {
  for (const value of [query(), query({ page: 10000, limit: 50, search: "x".repeat(160) })]) assert.doesNotThrow(() => validateQuery(value));
  for (const patch of [{ page: 0 }, { page: 10001 }, { page: 1.5 }, { limit: 0 }, { limit: 51 }, { search: "x".repeat(161) }, { status: "approved" }, { ownerId: "emp_other" }, { employeeId: "emp_a" }, { organizationId: "org" }, { role: "hr" }, { planId: {} }]) assert.throws(() => validateQuery(query(patch)), JSON.stringify(patch));
});
test("Employee, Manager, Team Lead and HR retrieve only their personally accountable scope", async () => {
  for (const [role, id, scope, count] of [["employee", "emp_a", "individual", 3], ["department_manager", "emp_manager", "department", 1], ["tech_lead", "emp_lead", "team", 1], ["hr", "emp_hr", "organization", 1]]) {
    const data = await storeFor(id, role).myGoalsAdapterForContext().list(query(), signal());
    assert.equal(data.self.id, id); assert.equal(data.summary.total, count); assert.ok(data.goals.every(goal => goal.ownerId === id && goal.scope === scope));
    assert.notEqual(data.self.id, "account-id");
  }
});
test("role and delegation do not grant another Employee's Goals", async () => {
  const store = storeFor("emp_a", "department_manager", { objectives: [row("mine"), row("delegated", { ownerId: "emp_peer", delegateIds: ["emp_a"] })] });
  const data = await store.myGoalsAdapterForContext().list(query(), signal());
  assert.equal(data.summary.total, 1); assert.equal(data.goals[0].id, "mine");
  await assert.rejects(store.myGoalsAdapterForContext().list(query({ ownerId: "emp_peer" }), signal()), error => error.code === "INVALID_QUERY");
});
test("the existing synthetic self is preserved without assigning sample Employee Goals to a login", async () => {
  const store = createPrototypePlanStore(); store.setContext("employee:a", { id: "emp_a", role: "employee", email: "Employee A" });
  const data = await store.myGoalsAdapterForContext().list(query(), signal());
  assert.equal(data.self.id, "prototype-self"); assert.equal(data.summary.total, 0);
});
test("missing, ambiguous or denied Employee context fails closed", async () => {
  for (const patch of [{ employee: null }, { employee: { id: "", label: "Missing" } }, { personalAccess: false }]) {
    const store = createPrototypePlanStore(); store.setContext("employee:a", { id: "account-a", role: "employee", ...patch });
    assert.equal(store.getPersonalSelf(), null); await assert.rejects(store.myGoalsAdapterForContext().list(query(), signal()), error => error.code === "FORBIDDEN");
  }
  await assert.rejects(createPrototypePlanStore().myGoalsAdapterForContext().list(query(), signal()), error => error.code === "FORBIDDEN");
});
test("total, active, pending approval and completed summarize the full owned population before filters", async () => {
  const adapter = storeFor().myGoalsAdapterForContext();
  for (const q of [query(), query({ search: "authentication" }), query({ status: "active" }), query({ planId: "demo-2" }), query({ page: 2, limit: 1 })]) {
    const data = await adapter.list(q, signal()); assert.deepEqual({ ...data.summary }, { total: 3, active: 1, pendingApproval: 1, completed: 1 });
  }
});
test("pending approval is unavailable if any owned approval is unknown", async () => {
  const adapter = storeFor("emp_a", "employee", { objectives: [row("a", { approval: null }), row("b", { approval: "pending", status: "draft" })] }).myGoalsAdapterForContext();
  const data = await adapter.list(query({ search: "b" }), signal()); assert.equal(data.summary.pendingApproval, null);
  assert.equal(summarize([], false).pendingApproval, null); assert.equal(summarize([], true).pendingApproval, 0);
});
test("title search is literal, case insensitive and never matches owner names alone", async () => {
  const adapter = storeFor().myGoalsAdapterForContext();
  assert.equal((await adapter.list(query({ search: "AUTHENTICATION" }), signal())).pagination.total, 1);
  assert.equal((await adapter.list(query({ search: "Employee A" }), signal())).pagination.total, 0);
  assert.equal((await adapter.list(query({ search: ".*" }), signal())).pagination.total, 0);
  assert.equal(filterOwned([], "emp_a", query()).length, 0);
});
test("Plan and lifecycle filters combine, pagination is bounded and out-of-range pages are empty", async () => {
  const adapter = storeFor().myGoalsAdapterForContext();
  const data = await adapter.list(query({ status: "completed", planId: "demo-plan" }), signal()); assert.equal(data.goals.length, 1); assert.equal(data.goals[0].status, "completed");
  const second = await adapter.list(query({ page: 2, limit: 1 }), signal()); assert.equal(second.goals.length, 1); assert.equal(second.pagination.total, 3);
  assert.equal((await adapter.list(query({ page: 10000 }), signal())).goals.length, 0);
  await assert.rejects(adapter.list(query({ planId: "missing" }), signal()), error => error.code === "PLAN_UNAVAILABLE");
});
test("closed and archived Plan history is readable while definition mutations stay locked", async () => {
  const store = storeFor("emp_a", "employee", { objectives: [row("closed", { planId: "demo-3", status: "completed" }), row("archived", { planId: "demo-5", status: "cancelled" })] });
  const data = await store.myGoalsAdapterForContext().list(query(), signal()); assert.equal(data.goals.length, 2);
  const detail = await store.detailAdapterForContext(undefined, true).get("closed", signal()); assert.equal(detail.planStatus, "closed"); assert.equal(detail.access.addKR, false);
});
test("hidden Plans and unknown parents do not expose Goals or parent identifiers", async () => {
  const plans = createPrototypePlanStore().getPlans().map(plan => ({ ...plan, canViewDetails: plan.id !== "demo-2" }));
  const store = createPrototypePlanStore(plans, { objectives: [row("mine", { parentId: "private-parent" }), row("hidden-plan", { planId: "demo-2" })] });
  store.setContext("employee:a", { id: "a", role: "employee", employee: employee() });
  const data = await store.myGoalsAdapterForContext().list(query(), signal()); assert.equal(data.goals.length, 1); assert.equal(data.goals[0].alignment, "unavailable"); assert.equal(data.goals[0].parent, null);
  assert.doesNotMatch(JSON.stringify(data), /private-parent|hidden-plan/);
});
test("authorized parent context needs the same Plan and broader scope; standalone differs from unavailable", async () => {
  const source = [row("root", { scope: "organization", parentId: null }), row("aligned", { parentId: "root" }), row("bad", { parentId: "aligned" }), row("standalone", { parentId: null, standaloneReason: "Independent priority" })];
  const data = await storeFor("emp_a", "employee", { objectives: source }).myGoalsAdapterForContext().list(query(), signal());
  assert.equal(data.goals.find(goal => goal.id === "aligned").parent.id, "root"); assert.equal(data.goals.find(goal => goal.id === "bad").alignment, "unavailable");
  assert.equal(data.goals.find(goal => goal.id === "standalone").alignment, "standalone"); assert.equal(data.goals.find(goal => goal.id === "root").alignment, "root");
});
test("unknown KR data stays null, confirmed empty stays empty and KR summaries strip private history", async () => {
  const source = [row("unknown"), row("empty", { keyResults: [] }), row("measured", { keyResults: [kr({ entries: [{ note: "private check-in" }], evidenceLinks: ["private evidence"], comments: ["private comment"] })] })];
  const store = storeFor("emp_a", "employee", { objectives: source }); const before = store.getSnapshot();
  const data = await store.myGoalsAdapterForContext().list(query(), signal());
  assert.equal(data.goals.find(goal => goal.id === "unknown").keyResults, null); assert.equal(data.goals.find(goal => goal.id === "empty").keyResults.length, 0);
  const measured = data.goals.find(goal => goal.id === "measured").keyResults[0]; assert.equal(measured.reportedActual, 8); assert.equal(measured.verifiedActual, 6);
  assert.doesNotMatch(JSON.stringify(data), /hasCheckIns|canEdit|entries|private/); assert.equal(store.getSnapshot(), before);
});
test("personal reads preserve authoritative progress and isolate returned objects", async () => {
  const store = storeFor("emp_a", "employee", { objectives: [row("mine", { reportedProgress: 7, verifiedProgress: null, keyResults: [kr()] })] });
  const adapter = store.myGoalsAdapterForContext(), data = await adapter.list(query(), signal());
  assert.equal(data.goals[0].reportedProgress, 7); assert.equal(data.goals[0].verifiedProgress, null);
  data.goals[0].keyResults[0].target = 999; assert.equal((await adapter.list(query(), signal())).goals[0].keyResults[0].target, 10);
  assert.equal(progressLabel(0), "0%"); assert.equal(progressLabel(null), "Unavailable"); assert.equal(actualLabel(0, "APIs"), "0 APIs"); assert.equal(actualLabel(null, "APIs"), "Unavailable");
});
test("the reference cap rejects 2,001 owned Goals and validates corrupt off-page records", async () => {
  await assert.rejects(storeFor("emp_a", "employee", { objectives: Array.from({ length: 2001 }, (_, i) => row(`goal-${i}`)) }).myGoalsAdapterForContext().list(query(), signal()), error => error.code === "INCOMPLETE_DATA");
  await assert.rejects(storeFor("emp_a", "employee", { objectives: [row("valid"), row("bad", { keyResults: [kr({ evidenceRequired: "true" })] })] }).myGoalsAdapterForContext().list(query({ search: "valid" }), signal()), error => error.code === "INVALID_DATA");
});
test("proposal capability also requires an eligible Plan and is never granted from role alone", async () => {
  assert.equal((await storeFor().myGoalsAdapterForContext().list(query(), signal())).access.proposeGoal, true);
  assert.equal((await storeFor("emp_manager", "department_manager").myGoalsAdapterForContext().list(query(), signal())).access.proposeGoal, false);
  const store = createPrototypePlanStore(createPrototypePlanStore().getPlans().map(plan => ({ ...plan, status: "closed" })));
  store.setContext("employee:a", { id: "a", role: "employee" }); assert.equal((await store.myGoalsAdapterForContext().list(query(), signal())).access.proposeGoal, false);
});
test("UI 05 self-proposal refreshes My Goals, UI 01/02/04/07 shared records and UI 06 definitions", async () => {
  const store = createPrototypePlanStore(); store.setContext("employee:a", { id: "a", role: "employee" });
  const row = await store.objectiveCreateAdapter.create({ mode: "propose", planId: "demo-plan", scope: "individual", title: "My proposal", description: "", parentId: "team" });
  const mine = await store.myGoalsAdapterForContext().list(query(), signal()); assert.equal(mine.summary.total, 1); assert.equal(mine.goals[0].id, row.id); assert.equal(mine.goals[0].keyResults.length, 0); assert.equal(mine.goals[0].verifiedProgress, null);
  const detail = store.detailAdapterForContext(undefined, true);
  await detail.add(row.id, { title: "API delivery", type: "increase", baseline: 0, target: 10, unit: "APIs", evidenceRequired: false, expectedVersion: 1 });
  assert.equal((await store.myGoalsAdapterForContext().list(query(), signal())).goals[0].keyResults.length, 1);
  assert.equal(store.getObjectives()[0].id, row.id); assert.equal(store.getPlans().find(plan => plan.id === "demo-plan").visibleObjectives, 1);
});
test("old-session and aborted reads reject, and personal detail reads cannot access peers", async () => {
  const store = storeFor(), adapter = store.myGoalsAdapterForContext(), pending = adapter.list(query(), signal());
  store.setContext("employee:b", { id: "b", role: "employee" }); await assert.rejects(pending); await assert.rejects(adapter.list(query(), signal()));
  const c = new AbortController(); c.abort(); await assert.rejects(store.myGoalsAdapterForContext().list(query(), c.signal));
  await assert.rejects(store.detailAdapterForContext(undefined, true).get("individual", signal()));
  store.setContext(null); await assert.rejects(store.myGoalsAdapterForContext().list(query(), signal()));
});
test("page verification rejects another Employee, foreign rows, duplicates, truncation and dishonest metadata", async () => {
  const data = await storeFor().myGoalsAdapterForContext().list(query(), signal()); assert.equal(verifyPage(data, "emp_a", query()), data);
  assert.throws(() => verifyPage(data, "account-id", query()));
  for (const patch of [{ self: { id: "peer", name: "Peer" } }, { goals: [{ ...data.goals[0], ownerId: "peer" }, ...data.goals.slice(1)] },
    { goals: [data.goals[0], data.goals[0], data.goals[2]] }, { goals: [] }, { pagination: { ...data.pagination, total: 3000 } },
    { summary: { ...data.summary, pendingApproval: -1 } }, { plans: [] }, { goals: [...data.goals].reverse() }]) assert.throws(() => verifyPage({ ...data, ...patch }, "emp_a", query()));
});
test("page verification rejects leaked parent fields and malformed KR summaries", async () => {
  const data = await storeFor().myGoalsAdapterForContext().list(query({ search: "authentication" }), signal());
  for (const patch of [{ parent: { id: "private", title: "Hidden" }, alignment: "unavailable" }, { keyResults: [kr({ evidenceRequired: "false" })] }, { keyResults: [kr(), kr()] }]) assert.throws(() => verifyPage({ ...data, goals: [{ ...data.goals[0], ...patch }] }, "emp_a", query({ search: "authentication" })));
});
test("cards render measurements, separate progress/actuals, nullable KR data and evidence policy", async () => {
  const app = mount(props()); assert.match(app.html(), /Loading personal Goals/); await app.settle(); const html = app.html();
  for (const expected of [/3 matching Goals/, /Accountable emp_a/, /40%/, /30%/, /Reported actual: 8 APIs/, /Verified actual: 6 APIs/, /Evidence required/, /Evidence optional/, /Key Result information unavailable/]) assert.match(html, expected);
  assert.equal(app.card("individual").props.open, false); app.card("individual").props.toggle(); app.render(); assert.equal(app.card("individual").props.open, true);
  assert.match(app.html(), /aria-expanded="true"/); assert.match(app.html(), /aria-controls="my-goals-test-individual-krs"/); app.unmount();
});
test("search/Plan/lifecycle changes reset page and expansion while summaries stay independent", async () => {
  const app = mount(props()); await app.settle(); app.card("individual").props.toggle(); app.render(); app.fill("search", "authentication"); await app.settle();
  assert.match(app.html(), /1 matching Goals/); assert.equal(app.card("individual").props.open, false);
  const summary = app.find(node => node.props["aria-label"] === "Personal Goal summary"); assert.match(renderToStaticMarkup(summary), /<strong>3<\/strong>/);
  app.fill("status", "completed"); await app.settle(); assert.match(app.html(), /No matching personal Goals/);
  app.button("Clear filters").props.onClick(); app.render(); await app.settle(); assert.match(app.html(), /3 matching Goals/); app.unmount();
});
test("pagination moves across a stable personal population and refresh clears obsolete expansions", async () => {
  const store = storeFor("emp_a", "employee", { objectives: Array.from({ length: 7 }, (_, i) => row(`goal-${i}`, { keyResults: [] })) });
  const app = mount(props({ adapter: store.myGoalsAdapterForContext() })); await app.settle();
  assert.match(app.html(), /Page 1 of 2/); app.button("Next").props.onClick(); app.render(); await app.settle(); assert.match(app.html(), /Page 2 of 2/);
  app.card("goal-6").props.toggle(); app.render(); app.render({ refreshKey: 1 }); await app.settle(); assert.equal(app.card("goal-6").props.open, false);
  app.button("Previous").props.onClick(); app.render(); await app.settle(); assert.match(app.html(), /Page 1 of 2/); app.unmount();
});
test("empty personal populations and empty filtered results use distinct messages", async () => {
  const store = createPrototypePlanStore(); store.setContext("employee:a", { id: "a", role: "employee" });
  const app = mount(props({ adapter: store.myGoalsAdapterForContext(), employeeId: "prototype-self" })); await app.settle(); assert.match(app.html(), /No personally owned Goals yet/); app.unmount();
  const filtered = mount(props()); await filtered.settle(); filtered.fill("planId", "demo-2"); await filtered.settle(); assert.match(filtered.html(), /No matching personal Goals/); filtered.unmount();
});
test("malformed or failed responses hide old cards and expose read retry without fallback", async () => {
  let reads = 0;
  const adapter = storeFor().myGoalsAdapterForContext();
  const app = mount(props({ adapter: { list(q, abortSignal) { if (++reads === 1) throw Error("Private failure"); return adapter.list(q, abortSignal); } } }));
  await app.settle(); assert.match(app.html(), /Unable to load My Goals/); assert.doesNotMatch(app.html(), /Private failure|Develop the authentication module/);
  app.button("Retry").props.onClick(); app.render(); await app.settle(); assert.equal(reads, 2); assert.match(app.html(), /3 matching Goals/); app.unmount();
});
test("obsolete reads cannot replace a new query, adapter or authenticated Employee", async () => {
  const old = deferred(), current = storeFor().myGoalsAdapterForContext();
  const app = mount(props({ adapter: { list: () => old.promise } })); await app.settle(); app.render({ adapter: current }); await app.settle();
  old.reject(Error("late failure")); await app.settle(); assert.match(app.html(), /3 matching Goals/); app.unmount();
  const pending = deferred(), other = mount(props({ adapter: { list: () => pending.promise } })); await other.settle(); other.unmount(); const updates = other.updates;
  pending.resolve(await current.list(query(), signal())); await other.settle(); assert.equal(other.updates, updates);
});
test("capabilities and ready destinations control proposal and detail buttons", async () => {
  let proposed = 0, viewed = 0; const app = mount(props({ onPropose() { proposed++; }, onView() { viewed++; } })); await app.settle();
  app.button("+ Propose Goal").props.onClick(); assert.equal(proposed, 1); app.card("individual").props.onView(); assert.equal(viewed, 1);
  app.render({ proposalReady: false, detailsReady: false }); assert.equal(app.button("+ Propose Goal").props.disabled, true); assert.equal(app.card("individual").props.ready, false); app.unmount();
});
test("identity and Employee keys isolate personal workspace state", () => {
  const Component = load("my-goals.tsx").default;
  assert.notEqual(Component(props()).key, Component(props({ identityKey: "employee:b" })).key);
  assert.notEqual(Component(props()).key, Component(props({ employeeId: "emp_b" })).key);
});
test("the shared route boundary covers only approved Goal paths and HR has one My Goals link", () => {
  const shell = modules({ imports: { "@/components/layout/employee-shell": { default: () => null }, "@/components/layout/hr-shell": { default: () => null }, "@/lib/auth": {}, "next/navigation": {}, "./use-goals-session": {} } })("personal-goals-shell.tsx");
  for (const route of ["/employee/goals", "/employee/goals/propose", "/employee/goals/objectives/goal-1"]) assert.equal(shell.isPersonalGoalPath(route), true);
  for (const route of ["/employee/profile", "/employee/reviews", "/employee/goals/objectives", "/hr/goals", "/employee/goals/objectives/x/extra"]) assert.equal(shell.isPersonalGoalPath(route), false);
  const Sidebar = load("sidebar-menu.tsx").default;
  const html = renderToStaticMarkup(React.createElement(Sidebar, { currentPath: "/employee/goals", onNavigate() {} }));
  assert.match(html, /href="\/employee\/goals" aria-current="page"/); assert.equal((html.match(/>My Goals<\/a>/g) ?? []).length, 1);
});
