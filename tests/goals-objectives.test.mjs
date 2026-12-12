import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { randomUUID } from "node:crypto";

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL("../components/goals/", import.meta.url));

function modules(overrides = {}) {
  const cache = new Map();
  function load(filename) {
    const absolute = path.resolve(root, filename);
    if (cache.has(absolute)) return cache.get(absolute);
    const exports = {};
    cache.set(absolute, exports);
    const compiled = ts.transpileModule(fs.readFileSync(absolute, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    }).outputText;
    vm.runInNewContext(compiled, {
      exports, AbortController, structuredClone, URLSearchParams, setTimeout, clearTimeout,
      ...overrides,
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

// Drive hooks and debounce timers deterministically using the existing Node tooling.
// React renders the resulting elements, including child components and ARIA markup.
function mount(filename, props) {
  const state = [], effects = [], timers = new Map();
  let stateIndex = 0, effectIndex = 0, nextTimer = 0, updates = 0, tree;
  let pending = [];
  const hooks = {
    useId: () => "objectives-test",
    useState(initial) {
      const index = stateIndex++;
      if (!(index in state)) state[index] = initial;
      return [state[index], next => { updates++; state[index] = typeof next === "function" ? next(state[index]) : next; }];
    },
    useEffect(callback, dependencies) {
      const index = effectIndex++;
      if (!effects[index] || dependencies.some((value, i) => value !== effects[index].dependencies[i])) {
        pending.push(() => {
          effects[index]?.cleanup?.();
          effects[index] = { dependencies, cleanup: callback() };
        });
      }
    },
  };
  const Component = modules({ react: hooks, setTimeout: callback => { timers.set(++nextTimer, callback); return nextTimer; }, clearTimeout: id => timers.delete(id) })(filename).default;
  const driver = {
    render(next = {}) {
      props = { ...props, ...next }; stateIndex = 0; effectIndex = 0;
      tree = Component(props);
      const callbacks = pending; pending = []; callbacks.forEach(callback => callback());
      return driver;
    },
    async settle() {
      const callbacks = [...timers.values()]; timers.clear(); callbacks.forEach(callback => callback());
      await new Promise(resolve => setImmediate(resolve));
      return driver.render();
    },
    html() { return renderToStaticMarkup(tree); },
    find(predicate) {
      function walk(node) {
        if (!React.isValidElement(node)) return undefined;
        if (predicate(node)) return node;
        for (const child of React.Children.toArray(node.props.children)) {
          const found = walk(child); if (found) return found;
        }
      }
      const found = walk(tree); assert.ok(found, "Expected element was not found"); return found;
    },
    unmount() { effects.forEach(effect => effect.cleanup?.()); },
    get updates() { return updates; },
  };
  return driver.render();
}

const load = modules();
const { localList, defaultQuery, progressText, validateObjectiveQuery } = load("objectives-utils.ts");
const { getPrototypeObjectiveSeed } = load("prototype-objectives.ts");
const { createPrototypePlanStore } = load("prototype-plans.ts");
const rows = () => getPrototypeObjectiveSeed();
const signal = () => new AbortController().signal;
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const button = text => node => node.type === "button" && node.props.children === text;
const select = name => node => node.type === "select" && node.props.id.endsWith(`-${name}`);
const objective = id => node => node.props.row?.id === id;
function props(overrides = {}) { return { adapter: createPrototypePlanStore().objectivesAdapter, query: { ...defaultQuery }, onQueryChange() {}, prototype: true, ...overrides }; }
const planInput = { title: "New session draft", description: "", startDate: "2027-01-01", endDate: "2027-06-30", graceDays: 0, approvalRequired: true };

test("UI 06 detail routes keep the existing Objectives sidebar entry selected", () => {
  const Sidebar = modules()("sidebar-menu.tsx").default;
  const html = renderToStaticMarkup(React.createElement(Sidebar, { currentPath: "/hr/goals/objectives/individual", onNavigate() {} }));
  assert.match(html, /href="\/hr\/goals\/objectives"[^>]*aria-current="page"/);
});

test("complete summary counts stay independent of all filters and pagination", () => {
  const source = rows(); const before = JSON.stringify(source);
  const summary = { total: 6, active: 4, draft: 1, completed: 1, cancelled: 0 };
  for (const patch of [{ limit: 2 }, { page: 2 }, { scope: "department" }, { planId: "missing" }, { search: "Anika" }, { status: "completed" }, { approval: "pending" }]) {
    assert.deepEqual({ ...localList(source, { ...defaultQuery, ...patch }).summary }, summary);
  }
  assert.equal(localList(source, { ...defaultQuery, limit: 2 }).objectives.length, 2);
  assert.equal(JSON.stringify(source), before);
});

test("literal case-insensitive search covers title/authorized owner only and all four scopes", () => {
  assert.equal(localList(rows(), { ...defaultQuery, search: " EMPLOYEE A " }).pagination.total, 3);
  assert.equal(localList(rows(), { ...defaultQuery, search: "BACKEND" }).pagination.total, 1);
  assert.equal(localList(rows(), { ...defaultQuery, search: ".*" }).pagination.total, 0);
  assert.equal(localList(rows(), { ...defaultQuery, search: "quality milestones" }).pagination.total, 0);
  for (const [scope, count] of [["organization", 1], ["department", 1], ["team", 1], ["individual", 3]]) {
    assert.equal(localList(rows(), { ...defaultQuery, scope }).pagination.total, count);
  }
});

test("approval is independent of lifecycle, including unavailable versus not submitted", () => {
  assert.equal(localList(rows(), { ...defaultQuery, status: "draft", approval: "pending" }).pagination.total, 1);
  const source = rows(); source[0].approval = null; source[1].approval = "not_submitted";
  assert.equal(localList(source, { ...defaultQuery, approval: "unavailable" }).objectives[0].id, "org");
  assert.equal(localList(source, { ...defaultQuery, approval: "not_submitted" }).objectives[0].id, "dept");
  source[0].status = "cancelled";
  assert.equal(localList(source, defaultQuery).summary.cancelled, 1);
});

test("stable title/ID sorting, limits and malformed filters are handled without progress calculation", () => {
  const source = rows();
  const page = localList(source, { ...defaultQuery, page: 2 });
  assert.equal(page.objectives.length, 1); assert.equal(page.objectives[0].id, "proposal");
  assert.equal(page.objectives[0].verifiedProgress, 0);
  assert.equal(localList([{ ...source[0], id: "z" }, { ...source[0], id: "a" }], defaultQuery).objectives[0].id, "a");
  for (const patch of [{ search: "x".repeat(121) }, { search: [] }, { scope: "other" }, { status: "approved" }, { approval: "active" }, { planId: {} }, { page: 0 }, { page: 100001 }, { limit: 101 }, { extra: "not allowed" }]) {
    assert.throws(() => validateObjectiveQuery({ ...defaultQuery, ...patch }));
  }
  for (const value of [null, NaN, Infinity, -1, 101]) assert.equal(progressText(value), "Unavailable");
  assert.equal(progressText(0), "0%"); assert.equal(progressText(58.54), "58.5%");
});

test("shared store reconciles all Plan and Overview counts to six actual objective records", async () => {
  const local = modules();
  const { prototypePlanStore: store } = local("prototype-plans.ts");
  const { loadDemoOverview } = local("overview.fixture.ts");
  assert.equal(store.getPlans().reduce((sum, plan) => sum + plan.visibleObjectives, 0), 6);
  assert.equal((await loadDemoOverview(null, signal())).summary.visibleObjectives, 6);
  assert.deepEqual(store.getPlans().filter(plan => plan.id !== "demo-plan").map(plan => plan.visibleObjectives), [0, 0, 0, 0]);
  const result = await store.objectivesAdapter.list({ ...defaultQuery, planId: "inaccessible-plan" }, signal());
  assert.equal(result.pagination.total, 0); assert.equal(result.summary.total, 6);
  assert.equal(result.plans.some(plan => plan.id === "inaccessible-plan"), false);
});

test("UI 03 drafts become filter options with zero objectives; projections are independent clones", async () => {
  let serial = 0;
  const store = createPrototypePlanStore(undefined, { createId: () => `new-${++serial}` });
  const created = await store.createAdapter.create(planInput);
  const result = await store.objectivesAdapter.list({ ...defaultQuery, planId: created.id }, signal());
  assert.equal(result.plans.length, 6); assert.equal(result.pagination.total, 0); assert.equal(result.summary.total, 6);
  assert.equal((await store.plansAdapter.detail(created.id, signal())).visibleObjectives, 0);
  const original = await store.objectivesAdapter.list(defaultQuery, signal());
  original.objectives[0].title = "Changed";
  assert.notEqual((await store.objectivesAdapter.list(defaultQuery, signal())).objectives[0].title, "Changed");
  const ac = new AbortController(); ac.abort(); await assert.rejects(store.objectivesAdapter.list(defaultQuery, ac.signal));
});

test("workspace renders five counts, separate progress bars, pagination and disabled UI 05 actions", async () => {
  const app = mount("objectives.tsx", props()); assert.match(app.html(), /Loading objectives/); await app.settle();
  const html = app.html(); assert.match(html, /6 matching objectives/); assert.match(html, /Page 1 of 2/);
  assert.equal((html.match(/role="progressbar"/g) ?? []).length, 10);
  assert.match(html, /aria-label="Verified progress: Deliver engineering requirements"/);
  assert.match(html, /role="region" aria-label="Objective results table" tabindex="0"/);
  assert.equal(app.find(button("+ Create Objective")).props.disabled, true);
  assert.equal(app.find(button("+ Create Objective")).props.title, "Available in UI 05");
  assert.doesNotMatch(html, /\+ Propose Goal/); app.unmount();
});

test("summary expands in the same workspace with matching controls and disabled UI 06 details", async () => {
  const app = mount("objectives.tsx", props()); await app.settle();
  app.find(objective("dept")).props.toggle(); app.render();
  const html = app.html(); assert.match(html, /Complete engineering deliverables and quality milestones/);
  assert.match(html, /aria-expanded="true" aria-controls="objectives-test-dept"/);
  assert.match(html, /id="objectives-test-dept"/); assert.match(html, /disabled="" title="Available in UI 06"/);
  assert.equal((html.match(/aria-expanded="true"/g) ?? []).length, 1);
  app.find(objective("dept")).props.toggle(); app.render(); assert.doesNotMatch(app.html(), /<h3>Objective summary/); app.unmount();
});

test("search and every filter reset page/summary; debounce cancels superseded queries", async () => {
  const store = createPrototypePlanStore(); const calls = [];
  const adapter = { list(query, abortSignal) { calls.push(query); return store.objectivesAdapter.list(query, abortSignal); } };
  const app = mount("objectives.tsx", props({ adapter, query: { ...defaultQuery, page: 2 }, onQueryChange: query => app.render({ query }) })); await app.settle();
  app.find(node => node.type === "input").props.onChange({ target: { value: "owner" } });
  app.find(node => node.type === "input").props.onChange({ target: { value: "engineering" } }); await app.settle();
  assert.equal(calls.length, 2); assert.equal(calls[1].page, 1); assert.equal(calls[1].search, "engineering");
  app.find(objective("dept")).props.toggle(); app.render(); assert.match(app.html(), /<h3>Objective summary/);
  for (const [name, value] of [["scope", "department"], ["plan", "demo-plan"], ["status", "active"], ["approval", "approved"]]) {
    app.find(select(name)).props.onChange({ target: { value } }); await app.settle();
    assert.doesNotMatch(app.html(), /<h3>Objective summary/); assert.match(app.html(), /Page 1 of 1/);
  }
  app.find(button("Clear filters")).props.onClick(); await app.settle();
  assert.match(app.html(), /6 matching objectives/); app.unmount();
});

test("pagination resets expanded rows and external filter changes cannot reopen cached summaries", async () => {
  const app = mount("objectives.tsx", props({ onQueryChange: query => app.render({ query }) })); await app.settle();
  app.find(objective("dept")).props.toggle(); app.render(); app.find(button("Next")).props.onClick(); await app.settle();
  assert.match(app.html(), /Page 2 of 2/); assert.doesNotMatch(app.html(), /<h3>Objective summary/);
  app.find(button("Previous")).props.onClick(); await app.settle(); assert.doesNotMatch(app.html(), /<h3>Objective summary/); app.unmount();
});

test("page shrink recovers to a valid page and genuine empty data stays empty", async () => {
  let source = rows();
  const adapter = { async list(query) { return { ...localList(source, query), plans: [], access: { createGoal: false, proposeGoal: false } }; } };
  const app = mount("objectives.tsx", props({ adapter, query: { ...defaultQuery, page: 3, limit: 2 }, onQueryChange: query => app.render({ query }) })); await app.settle();
  assert.match(app.html(), /Page 3 of 3/);
  source = source.slice(0, 1); app.render({ refreshKey: 1 }); await app.settle(); await app.settle();
  assert.match(app.html(), /Page 1 of 1/); assert.match(app.html(), /1 matching objective/);
  source = []; app.render({ refreshKey: 2 }); await app.settle();
  assert.match(app.html(), /No objectives in this view/); assert.doesNotMatch(app.html(), /Banking/); app.unmount();
});

test("nullable metadata/progress and invalid progress render Unavailable, while zero stays a real bar", async () => {
  const source = rows(); source[0] = { ...source[0], ownerName: null, planTitle: null, approval: null, reportedProgress: null, verifiedProgress: NaN };
  const adapter = { async list(query) { return { ...localList(source, query), plans: [], access: { createGoal: false, proposeGoal: false } }; } };
  const app = mount("objectives.tsx", props({ adapter, query: { ...defaultQuery, limit: 100 } })); await app.settle();
  assert.match(app.html(), /Plan unavailable/); assert.match(app.html(), /Unavailable/);
  assert.equal((app.html().match(/role="progressbar"/g) ?? []).length, 10);
  assert.match(app.html(), /aria-valuenow="0"/); assert.doesNotMatch(app.html(), /NaN%/);
  app.find(objective("org")).props.toggle(); app.render(); assert.match(app.html(), /<dd>Unavailable<\/dd>/); app.unmount();
});

test("retrieval errors, synchronous failures and malformed page responses expose safe retry only", async () => {
  let fail = true;
  const store = createPrototypePlanStore();
  const adapter = { list: (...args) => { if (fail) throw new Error("Private server details"); return store.objectivesAdapter.list(...args); } };
  const app = mount("objectives.tsx", props({ adapter })); await app.settle();
  assert.match(app.html(), /Unable to load objectives/); assert.doesNotMatch(app.html(), /Banking|Private server details/);
  fail = false; app.find(button("Retry")).props.onClick(); app.render(); await app.settle(); assert.match(app.html(), /6 matching objectives/);
  app.render({ adapter: { async list(query) { return { ...(await store.objectivesAdapter.list(query, signal())), pagination: { page: 99, limit: 5, total: 6 } }; } } });
  await app.settle(); assert.match(app.html(), /Unable to load objectives/); app.unmount();
});

test("stale success/error and unmounted requests never replace the latest authorized page", async () => {
  for (const fails of [false, true]) {
    const pending = deferred(); let aborted;
    const app = mount("objectives.tsx", props({ adapter: { list: (_, abortSignal) => { aborted = abortSignal; return pending.promise; } } })); await app.settle();
    app.render({ adapter: createPrototypePlanStore().objectivesAdapter }); await app.settle();
    assert.equal(aborted.aborted, true); const updates = app.updates;
    if (fails) pending.reject(new Error()); else pending.resolve({});
    await app.settle(); assert.equal(app.updates, updates); assert.match(app.html(), /6 matching objectives/); app.unmount();
  }
  const pending = deferred(); const app = mount("objectives.tsx", props({ adapter: { list: () => pending.promise } })); await app.settle();
  app.unmount(); const updates = app.updates; pending.resolve({}); await app.settle(); assert.equal(app.updates, updates);
});

test("creation/proposal capabilities and per-record detail permissions stay separate from route availability", async () => {
  const store = createPrototypePlanStore(undefined, { createGoal: false, proposeGoal: true });
  const app = mount("objectives.tsx", props({ adapter: store.objectivesAdapter })); await app.settle();
  assert.doesNotMatch(app.html(), /\+ Create Objective/); assert.equal(app.find(button("+ Propose Goal")).props.disabled, true);
  let proposed = false; app.render({ onPropose() { proposed = true; } });
  app.find(button("+ Propose Goal")).props.onClick(); assert.equal(proposed, true);
  const source = rows(); source[1].canViewDetails = false;
  app.render({ adapter: { async list(query) { return { ...localList(source, query), plans: [], access: { createGoal: false, proposeGoal: false } }; } } }); await app.settle();
  app.find(objective("dept")).props.toggle(); app.render(); assert.doesNotMatch(app.html(), /View Goal Details/); app.unmount();
});

test("identity changes reject old reads, clear shared drafts and fail closed on logout", async () => {
  let actor = { id: "actor-a", role: "hr" }, token = "secret-token-a";
  const events = new Map();
  const local = modules({ crypto: { randomUUID }, window: { addEventListener: (name, callback) => events.set(name, callback) }, imports: {
    "@/lib/auth": { getCurrentUser: () => actor, getToken: () => token, getDashboardPath: () => "/login" },
    "next/navigation": { useRouter: () => ({ replace() {} }) },
  } });
  const session = local("use-goals-session.ts");
  const store = local("prototype-plans.ts").prototypePlanStore;
  const unsubscribe = session.subscribeGoalsSession(() => {});
  const firstContext = session.getGoalsSessionSnapshot(); assert.match(firstContext, /actor-a/); assert.doesNotMatch(firstContext, /secret-token/);
  const created = await store.createAdapter.create(planInput); assert.equal(created.status, "draft");
  assert.equal(store.getPlans().length, 6);
  const read = store.objectivesAdapter.list(defaultQuery, signal());
  actor = { id: "actor-b", role: "hr" }; token = "secret-token-b";
  events.get("performance-auth-change")({ type: "performance-auth-change" });
  await assert.rejects(read, /session changed/);
  assert.equal(store.getPlans().length, 5);
  await assert.rejects(store.plansAdapter.detail(created.id, signal()));
  assert.match(session.getGoalsSessionSnapshot(), /actor-b/); assert.doesNotMatch(session.getGoalsSessionSnapshot(), /actor-a/);
  const revision = store.getSnapshot(); events.get("storage")({ type: "storage", key: "unrelated-setting" }); assert.equal(store.getSnapshot(), revision);
  unsubscribe(); actor = null; token = null; events.get("performance-auth-change")({ type: "performance-auth-change" });
  assert.equal(store.getPlans().length, 0); assert.equal(store.getObjectives().length, 0);
  await assert.rejects(store.objectivesAdapter.list(defaultQuery, signal()));
  actor = { id: "actor-b", role: "employee" }; token = "employee-token";
  events.get("performance-auth-change")({ type: "performance-auth-change" });
  assert.match(session.getGoalsSessionSnapshot(), /^employee:/);
  assert.equal(store.getObjectives().length, 0);
  await assert.rejects(store.createAdapter.create(planInput));
  assert.equal(store.getAccess().createGoal, false);
  assert.equal(store.getAccess().proposeGoal, true);
  actor = { id: "actor-c", role: "admin" };
  events.get("performance-auth-change")({ type: "performance-auth-change" });
  assert.match(session.getGoalsSessionSnapshot(), /^anonymous:/);
});


