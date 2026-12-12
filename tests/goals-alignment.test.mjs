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
      exports, structuredClone, AbortController, crypto: { randomUUID }, ...overrides,
      require(name) {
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
    useId: () => "alignment-test",
    useState(initial) { const i = si++; if (!(i in state)) state[i] = typeof initial === "function" ? initial() : initial; return [state[i], next => { updates++; state[i] = typeof next === "function" ? next(state[i]) : next; }]; },
    useMemo: callback => callback(),
    useEffect(callback, deps) { const i = ei++; if (!effects[i] || deps.some((value, j) => value !== effects[i].deps[j])) pending.push(() => { effects[i]?.cleanup?.(); effects[i] = { deps, cleanup: callback() }; }); },
  };
  const Component = modules({ react: hooks })("goal-alignment.tsx").AlignmentWorkspace;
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
    branch: id => app.find(node => node.props.node?.goal.id === id),
    unmount() { effects.forEach(effect => effect.cleanup?.()); },
    get updates() { return updates; },
  };
  return app.render();
}
const load = modules();
const { buildTree, emptyFilters, progressLabel } = load("alignment-tree.ts");
const { createPrototypePlanStore } = load("prototype-plans.ts");
const signal = () => new AbortController().signal;
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const row = (id, scope, parentId, patch = {}) => ({ id, scope, parentId, title: id, description: "", planId: "demo-plan", planTitle: "Banking Application Delivery", ownerName: "Employee A", ownerId: "emp_a",
  status: "active", approval: "approved", aggregationMode: "own_key_results", canViewDetails: true, reportedProgress: 40, verifiedProgress: null,
  alignment: parentId ? "aligned" : scope === "organization" ? "root" : "standalone", standaloneReason: "An independent outcome", ...patch });
const sample = () => ({ planId: "demo-plan", plans: [{ id: "demo-plan", title: "Banking Application Delivery", status: "active" }, { id: "demo-2", title: "Development", status: "draft" }], goals: [
  row("org", "organization", null), row("dept", "department", "org"), row("team", "team", "dept"),
  row("individual", "individual", "team", { title: "Authentication reliability", reportedProgress: 40, verifiedProgress: 30 }),
  row("training", "individual", "org", { status: "completed" }), row("standalone", "individual", null, { status: "draft", approval: "not_submitted", reportedProgress: 0 }),
  row("unavailable", "individual", null, { alignment: "unavailable" }),
] });
const props = patch => ({ adapter: createPrototypePlanStore().alignmentAdapterForContext(), identityKey: "hr:a", onView() {}, ...patch });

test("full hierarchy, skipped scope, multiple roots and stable counts use direct parent links", () => {
  const data = sample(), before = JSON.stringify(data), built = buildTree(data);
  assert.equal(built.matchingCount, 7); assert.equal(built.renderedCount, 7); assert.equal(built.roots.length, 3);
  const org = built.roots.find(node => node.goal.id === "org");
  assert.ok(org.children.some(node => node.goal.id === "training"));
  assert.equal(org.children.find(node => node.goal.id === "dept").children[0].children[0].goal.id, "individual");
  assert.deepEqual({ ...built.scopeCounts }, { organization: 1, department: 1, team: 1, individual: 4 });
  assert.equal(JSON.stringify(data), before);
});
test("search and combined filters keep only matches and their authorized context ancestors", () => {
  const built = buildTree(sample(), { search: "AUTHENTICATION", scope: "individual", status: "active" });
  assert.equal(built.matchingCount, 1); assert.equal(built.renderedCount, 4); assert.equal(built.roots[0].contextOnly, true);
  assert.equal(built.roots[0].children[0].children[0].children[0].contextOnly, false);
  assert.equal(built.roots[0].children.some(node => node.goal.id === "training"), false);
  assert.equal(built.scopeCounts.individual, 4);
  assert.equal(buildTree(sample(), { ...emptyFilters, search: "employee a", scope: "department" }).matchingCount, 1);
});
test("matching a parent does not pull unrelated descendants into the filtered tree", () => {
  const built = buildTree(sample(), { ...emptyFilters, scope: "organization" });
  assert.equal(built.matchingCount, 1); assert.equal(built.renderedCount, 1); assert.equal(built.roots[0].children.length, 0);
  assert.equal(buildTree(sample(), { search: "", scope: "department", status: "completed" }).roots.length, 0);
});
test("unavailable and invalid branches retain visible Goals without inventing ancestors", () => {
  const data = sample(); data.goals.push(row("invalid", "team", null, { alignment: "invalid" }));
  const built = buildTree(data); assert.equal(built.integrityCount, 1);
  assert.equal(built.roots.find(node => node.goal.id === "unavailable").children.length, 0);
  assert.equal(built.roots.find(node => node.goal.id === "invalid").goal.parentId, null);
});
test("duplicate IDs, cross-Plan rows, same-scope links, cycles and leaked unavailable links fail the complete response", () => {
  const data = sample();
  for (const goals of [[data.goals[0], data.goals[0]], [{ ...data.goals[0], planId: "foreign" }],
    [row("a", "team", "b"), row("b", "team", "a")], [row("a", "individual", "a")],
    [row("a", "individual", "hidden", { alignment: "unavailable" })], [row("a", "organization", null, { alignment: "standalone" })],
    [row("a", "individual", null, { alignment: "root" })], [row("a", "individual", "missing")]]) assert.throws(() => buildTree({ ...data, goals }));
});
test("malformed metadata, Plan options and selection are rejected before rendering", () => {
  const data = sample();
  for (const patch of [{ id: "" }, { scope: "__proto__" }, { title: 1 }, { ownerName: {} }, { status: "approved" }, { approval: "unknown" }, { aggregationMode: "unknown" }, { canViewDetails: "true" }]) assert.throws(() => buildTree({ ...data, goals: [{ ...data.goals[0], ...patch }] }));
  for (const patch of [{ plans: [...data.plans, data.plans[0]] }, { planId: "missing" }, { planId: null }, { plans: {} }, { goals: null }]) assert.throws(() => buildTree({ ...data, ...patch }));
});
test("2,000 Goals are complete; 2,001 fail instead of truncating", async () => {
  const data = sample(); data.goals = Array.from({ length: 2000 }, (_, i) => row(`goal-${i}`, "individual", null));
  assert.equal(buildTree(data).matchingCount, 2000); data.goals.push(row("overflow", "individual", null));
  assert.throws(() => buildTree(data));
  const adapter = createPrototypePlanStore(undefined, { objectives: data.goals }).alignmentAdapterForContext();
  await assert.rejects(adapter.get(null, signal()), error => error.code === "HIERARCHY_LIMIT");
});
test("progress formatting never treats unavailable as zero or calculates parent progress", () => {
  for (const value of [null, NaN, Infinity, -1, 101, "40"]) assert.equal(progressLabel(value), "Unavailable");
  assert.equal(progressLabel(0), "0%"); assert.equal(progressLabel(58.5), "58.5%");
  const data = sample(); data.goals[0].reportedProgress = 7;
  assert.equal(buildTree(data).roots.find(node => node.goal.id === "org").goal.reportedProgress, 7);
});
test("the adapter reads the six shared Goals with actual relationships and unchanged metadata", async () => {
  const store = createPrototypePlanStore(), before = JSON.stringify(store.getObjectives());
  const data = await store.alignmentAdapterForContext().get(null, signal()), tree = buildTree(data);
  assert.equal(data.planId, "demo-plan"); assert.equal(data.goals.length, 6);
  assert.deepEqual({ ...tree.scopeCounts }, { organization: 1, department: 1, team: 1, individual: 3 });
  assert.equal(data.goals.find(goal => goal.id === "proposal").parentId, "team");
  assert.equal(data.goals.find(goal => goal.id === "proposal").approval, "pending");
  assert.equal(data.goals.find(goal => goal.id === "org").aggregationMode, null);
  assert.equal(data.goals.find(goal => goal.id === "individual").reportedProgress, 40);
  assert.equal(JSON.stringify(store.getObjectives()), before); assert.equal(store.getSnapshot(), 0);
  data.goals[0].title = "Changed"; assert.notEqual((await store.alignmentAdapterForContext().get(null, signal())).goals[0].title, "Changed");
});
test("UI 03 Plans and UI 05 drafts appear in alignment through the same shared collection", async () => {
  const store = createPrototypePlanStore(), adapter = store.alignmentAdapterForContext();
  const plan = await store.createAdapter.create({ title: "Shared plan", description: "", startDate: "2027-01-01", endDate: "2027-06-30", graceDays: 0, approvalRequired: true });
  assert.equal((await adapter.get(plan.id, signal())).goals.length, 0);
  const goal = await store.objectiveCreateAdapter.create({ mode: "assign", planId: plan.id, scope: "individual", title: "Independent outcome", description: "", ownerId: "emp_a", standaloneReason: "A justified independent priority" });
  const data = await adapter.get(plan.id, signal()); assert.equal(data.goals.length, 1); assert.equal(data.goals[0].id, goal.id); assert.equal(data.goals[0].alignment, "standalone");
  assert.equal(data.goals[0].verifiedProgress, null);
  assert.equal((await store.detailAdapterForContext().get(goal.id, signal())).title, data.goals[0].title);
});
test("authorized empty Plans and no authorized Plans remain distinct", async () => {
  const store = createPrototypePlanStore();
  const empty = await store.alignmentAdapterForContext().get("demo-2", signal()); assert.equal(empty.planId, "demo-2"); assert.equal(empty.goals.length, 0);
  const none = await createPrototypePlanStore([]).alignmentAdapterForContext().get(null, signal());
  assert.equal(none.planId, null); assert.equal(none.plans.length, 0); assert.equal(buildTree(none).matchingCount, 0);
  const hiddenPlans = store.getPlans().map(plan => ({ ...plan, canViewDetails: false }));
  const denied = createPrototypePlanStore(hiddenPlans).alignmentAdapterForContext();
  assert.equal((await denied.get(null, signal())).plans.length, 0); await assert.rejects(denied.get("demo-plan", signal()), error => error.code === "PLAN_UNAVAILABLE");
});
test("closed/archived Plans and cancelled/completed Goals retain historical parent links", async () => {
  for (const status of ["closed", "archived"]) {
    const plans = createPrototypePlanStore().getPlans().map(plan => ({ ...plan, status }));
    const objectives = [row("org", "organization", null, { status: "cancelled" }), row("completed", "individual", "org", { status: "completed" })];
    const data = await createPrototypePlanStore(plans, { objectives }).alignmentAdapterForContext().get("demo-plan", signal());
    assert.equal(data.plans[0].status, status); assert.equal(buildTree(data).roots[0].children[0].goal.id, "completed");
  }
});
test("missing parents are sanitized and invalid visible links are detached without persisting repairs", async () => {
  const objectives = [row("org", "organization", null), row("bad", "organization", "org"), row("missing", "individual", "private-parent"), row("rootless", "team", null, { standaloneReason: null }), row("child", "individual", "bad")];
  const store = createPrototypePlanStore(undefined, { objectives }), adapter = store.alignmentAdapterForContext();
  const data = await adapter.get(null, signal());
  assert.equal(data.goals.find(goal => goal.id === "missing").alignment, "unavailable"); assert.doesNotMatch(JSON.stringify(data), /private-parent/);
  assert.equal(data.goals.find(goal => goal.id === "bad").parentId, null); assert.equal(data.goals.find(goal => goal.id === "rootless").alignment, "invalid");
  assert.equal(buildTree(data).integrityCount, 2); assert.equal(store.getObjectives().find(goal => goal.id === "bad").parentId, "org");
});
test("cross-Plan parents never attach and ambiguous duplicate source IDs fail closed", async () => {
  const objectives = [row("foreign", "organization", null, { planId: "demo-2" }), row("child", "individual", "foreign")];
  const data = await createPrototypePlanStore(undefined, { objectives }).alignmentAdapterForContext().get("demo-plan", signal());
  assert.equal(data.goals[0].alignment, "invalid"); assert.equal(data.goals[0].parentId, null);
  await assert.rejects(createPrototypePlanStore(undefined, { objectives: [row("same", "organization", null), row("same", "organization", null)] }).alignmentAdapterForContext().get(null, signal()), error => error.code === "INVALID_HIERARCHY");
});
test("detail capability is separate from authorized alignment visibility", async () => {
  const data = await createPrototypePlanStore(undefined, { objectives: [row("org", "organization", null, { canViewDetails: false }), row("child", "individual", "org")] }).alignmentAdapterForContext().get(null, signal());
  assert.equal(data.goals.length, 2); assert.equal(data.goals[0].canViewDetails, false); assert.equal(buildTree(data).roots[0].children[0].goal.id, "child");
});
test("aborted, unauthorized, old-session and missing Plan reads cannot expose a snapshot", async () => {
  const store = createPrototypePlanStore(); store.setContext("hr:a", { id: "a", role: "hr" });
  const adapter = store.alignmentAdapterForContext("hr:a"), pending = adapter.get(null, signal());
  store.setContext("hr:b", { id: "b", role: "hr" }); await assert.rejects(pending); await assert.rejects(adapter.get(null, signal()));
  const current = store.alignmentAdapterForContext(), c = new AbortController(); c.abort(); await assert.rejects(current.get(null, c.signal));
  await assert.rejects(current.get("missing", signal()), error => error.code === "PLAN_UNAVAILABLE");
  await assert.rejects(current.get("", signal()), error => error.code === "INVALID_QUERY");
  store.setContext("employee:a", { id: "a", role: "employee" }); await assert.rejects(store.alignmentAdapterForContext().get(null, signal()), error => error.code === "FORBIDDEN");
  store.setContext(null); await assert.rejects(store.alignmentAdapterForContext().get(null, signal()));
});
test("component loading, four scope counts, historical Goals, separate progress and aggregation availability", async () => {
  const app = mount(props()); assert.match(app.html(), /Loading alignment/); assert.doesNotMatch(app.html(), /6 matching/); await app.settle();
  const html = app.html(); assert.match(html, /6 matching/); assert.match(html, /40%/); assert.match(html, /30%/); assert.match(html, /Completed/); assert.match(html, /Aggregation unavailable/);
  assert.match(html, /aria-label="Verified progress: Develop the authentication module"/); assert.match(html, /Own Key Results/); app.unmount();
});
test("filters preserve context, keep scope counts stable and force open matching paths", async () => {
  const app = mount(props({ adapter: { async get() { return sample(); } } })); await app.settle();
  app.button("Collapse all").props.onClick(); app.render(); assert.match(app.html(), /hidden=""/);
  app.fill("search", "authentication"); assert.match(app.html(), /1 matching/); assert.match(app.html(), /4 in filtered tree/); assert.match(app.html(), /Context only/);
  assert.equal(app.button("Collapse all").props.disabled, true); assert.equal(app.button("Expand all").props.disabled, true); assert.doesNotMatch(app.html(), /hidden=""/);
  app.fill("scope", "department"); assert.match(app.html(), /No matching authorized Goals/);
  app.button("Clear filters").props.onClick(); app.render(); assert.match(app.html(), /7 matching/); app.unmount();
});
test("per-branch expand/collapse and all controls preserve node identity", async () => {
  const app = mount(props({ adapter: { async get() { return sample(); } } })); await app.settle();
  const branch = app.branch("org"); branch.props.toggle("org"); app.render(); assert.equal(app.branch("org").props.collapsed.has("org"), true);
  app.button("Expand all").props.onClick(); app.render(); assert.equal(app.branch("org").props.collapsed.size, 0);
  app.button("Collapse all").props.onClick(); app.render(); assert.equal(app.branch("org").props.collapsed.size, 7); app.unmount();
});
test("Plan changes clear filters/expansion immediately and reject mismatched Plan responses", async () => {
  const app = mount(props({ adapter: { async get() { return sample(); } } })); await app.settle(); app.fill("search", "Authentication");
  app.fill("planId", "demo-2"); assert.equal(app.find(node => node.props.name === "search").props.value, ""); assert.match(app.html(), /Loading alignment/);
  await app.settle(); assert.match(app.html(), /Alignment data is inconsistent/); assert.doesNotMatch(app.html(), /Authentication reliability/); app.unmount();
});
test("empty Plan, no Plan and no matching Goals have separate messages", async () => {
  for (const [data, message] of [{ ...sample(), goals: [] }, { planId: null, plans: [], goals: [] }].map((data, i) => [data, i ? /No authorized Goal Plans/ : /No authorized Goals in this Plan/])) {
    const app = mount(props({ adapter: { async get() { return data; } } })); await app.settle(); assert.match(app.html(), message); assert.equal(app.button("Expand all").props.disabled, true); app.unmount();
  }
});
test("invalid alignment roots produce a read-only integrity warning", async () => {
  const data = sample(); data.goals.push(row("bad", "team", null, { alignment: "invalid" }));
  const app = mount(props({ adapter: { async get() { return data; } } })); await app.settle();
  assert.match(app.html(), /Some visible Goals have invalid alignment/); assert.match(app.html(), /Alignment data issue/); assert.doesNotMatch(app.html(), /Reparent|Delete|Create Goal/); app.unmount();
});
test("errors and synchronous failures expose safe retry and never render fallback Goals or zero counts", async () => {
  let reads = 0; const app = mount(props({ adapter: { get() { if (++reads === 1) throw Error("Private error"); return Promise.resolve(sample()); } } }));
  await app.settle(); assert.match(app.html(), /Unable to load authorized alignment/); assert.match(app.html(), /Unavailable/); assert.doesNotMatch(app.html(), /Private error|Authentication reliability/);
  app.button("Retry").props.onClick(); app.render(); await app.settle(); assert.equal(reads, 2); assert.match(app.html(), /Authentication reliability/); app.unmount();
});
test("limit, permission and invalid-data errors are distinct and retain no old hierarchy", async () => {
  for (const [code, message] of [["HIERARCHY_LIMIT", /No partial tree/], ["FORBIDDEN", /do not have access/], ["INVALID_HIERARCHY", /data is inconsistent/]]) {
    const app = mount(props({ adapter: { async get() { throw { code }; } } })); await app.settle(); assert.match(app.html(), message); app.unmount();
  }
  const data = sample(); data.goals.push(data.goals[0]);
  const app = mount(props({ adapter: { async get() { return data; } } })); await app.settle(); assert.match(app.html(), /No hierarchy was rendered/); app.unmount();
});
test("obsolete successes/failures and unmounted reads cannot update the current workspace", async () => {
  for (const fails of [false, true]) {
    const old = deferred(), requests = [];
    const app = mount(props({ adapter: { get(plan, abortSignal) { requests.push(abortSignal); return old.promise; } } })); await app.settle();
    app.render({ adapter: { async get() { return { ...sample(), goals: [] }; } } }); await app.settle(); assert.equal(requests[0].aborted, true);
    if (fails) old.reject(Error("obsolete")); else old.resolve(sample()); await app.settle(); assert.match(app.html(), /No authorized Goals in this Plan/); assert.doesNotMatch(app.html(), /Authentication reliability/); app.unmount();
  }
  const pending = deferred(), app = mount(props({ adapter: { get: () => pending.promise } })); await app.settle(); app.unmount(); const updates = app.updates;
  pending.resolve(sample()); await app.settle(); assert.equal(app.updates, updates);
});
test("shared revision refreshes the selected Plan without resetting its filters", async () => {
  const calls = []; const app = mount(props({ adapter: { async get(plan) { calls.push(plan); return { ...sample(), planId: plan ?? "demo-plan", goals: plan === "demo-2" ? [] : sample().goals }; } } }));
  await app.settle(); app.fill("planId", "demo-2"); await app.settle(); app.fill("search", "preserved"); app.render({ refreshKey: 1 }); await app.settle();
  assert.equal(calls.at(-1), "demo-2"); assert.equal(app.find(node => node.props.name === "search").props.value, "preserved"); app.unmount();
});
test("View Objective needs both per-record permission and an authorized destination", async () => {
  let viewed; const data = sample(); data.goals.find(goal => goal.id === "standalone").canViewDetails = false;
  const app = mount(props({ adapter: { async get() { return data; } }, onView(id) { viewed = id; } })); await app.settle();
  const branch = app.branch("org"), Branch = branch.type;
  const html = renderToStaticMarkup(React.createElement(Branch, { ...branch.props, node: { goal: data.goals.find(goal => goal.id === "standalone"), children: [], contextOnly: false } }));
  assert.match(html, /disabled="" aria-label="View Objective: standalone"/);
  const rendered = Branch({ ...branch.props, node: { goal: data.goals[0], children: [], contextOnly: false } });
  const button = React.Children.toArray(rendered.props.children)[0].props.children[2].props.children[2]; button.props.onClick(); assert.equal(viewed, "org");
  app.render({ onView: undefined }); assert.match(app.html(), /disabled="" aria-label="View Objective: org"/); app.unmount();
});
test("identity keys remount Plan/filter state and the sidebar highlights only Goal Alignment", () => {
  const Component = load("goal-alignment.tsx").default;
  assert.notEqual(Component(props()).key, Component(props({ identityKey: "hr:b" })).key);
  const Sidebar = load("sidebar-menu.tsx").default;
  const html = renderToStaticMarkup(React.createElement(Sidebar, { currentPath: "/hr/goals/alignment", onNavigate() {} }));
  assert.match(html, /href="\/hr\/goals\/alignment" aria-current="page"/);
  assert.equal((html.match(/>Goal Alignment<\/a>/g) ?? []).length, 1);
});
test("late responses from a previous Plan cannot replace the selected Plan or its empty state", async () => {
  const delayed = deferred(), requests = [];
  const app = mount(props({ adapter: { get(plan, abortSignal) {
    requests.push({ plan, abortSignal });
    if (plan === "demo-2") return delayed.promise;
    return Promise.resolve(sample());
  } } }));
  await app.settle(); app.fill("planId", "demo-2"); await app.settle(); app.fill("planId", "demo-plan"); await app.settle();
  assert.equal(requests.find(request => request.plan === "demo-2").abortSignal.aborted, true);
  delayed.resolve({ ...sample(), planId: "demo-2", goals: [] }); await app.settle();
  assert.match(app.html(), /7 matching/); assert.equal(app.find(node => node.props.name === "planId").props.value, "demo-plan"); app.unmount();
});
test("read failure preserves authorized Plan options for recovery without retaining stale Goals", async () => {
  const app = mount(props({ adapter: { async get(plan) {
    if (plan === "demo-2") throw { code: "PLAN_UNAVAILABLE" };
    return sample();
  } } }));
  await app.settle(); app.fill("planId", "demo-2"); await app.settle();
  assert.match(app.html(), /Goal Plan unavailable/); assert.doesNotMatch(app.html(), /Authentication reliability/);
  assert.equal(app.find(node => node.props.name === "planId").props.disabled, false);
  app.fill("planId", "demo-plan"); await app.settle(); assert.match(app.html(), /7 matching/); app.unmount();
});
