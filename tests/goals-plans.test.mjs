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
const { filterPlans, formatDate, countText, defaultPlanQuery, readPlanQuery, planListHref, planDetailHref } = load("plans-utils.ts");
const { getPrototypePlans, prototypePlansAdapter: adapter } = load("prototype-plans.ts");
const { loadDemoOverview } = load("overview.fixture.ts");
const signal = () => new AbortController().signal;
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const button = text => node => node.type === "button" && node.props.children === text;
function listProps(overrides = {}) { return { adapter, query: { ...defaultPlanQuery }, onQueryChange() {}, onView() {}, prototype: true, ...overrides }; }

test("all five summary counts describe the complete population before filters and pagination", () => {
  const plans = getPrototypePlans();
  const before = JSON.stringify(plans);
  const data = filterPlans(plans, { search: " BANKING ", status: "active", page: 1, limit: 2 }, false);
  assert.deepEqual({ ...data.summary }, { total: 5, active: 2, draft: 1, closed: 1, archived: 1 });
  assert.equal(data.pagination.total, 1);
  assert.equal(data.plans.length, 1);
  assert.equal(data.access.createPlan, false);
  assert.equal("approvalRequired" in data.plans[0], false);
  assert.equal(JSON.stringify(plans), before);
});

test("literal title/description search, stable sorting and page boundaries", () => {
  const plans = getPrototypePlans();
  const query = { ...defaultPlanQuery, limit: 2 };
  assert.equal(filterPlans(plans, { ...query, search: ".*" }, false).pagination.total, 0);
  assert.equal(filterPlans(plans, { ...query, search: "CROSS-TEAM" }, false).plans[0].id, "demo-4");
  assert.equal(filterPlans(plans, { ...query, page: 2 }, false).plans[0].id, "demo-2");
  assert.equal(filterPlans(plans, { ...query, page: 3 }, false).plans.length, 1);
  assert.equal(filterPlans(plans, { ...query, page: 4 }, false).plans.length, 0);
  const duplicates = [{ ...plans[0], id: "z" }, { ...plans[0], id: "a" }];
  assert.equal(filterPlans(duplicates, query, false).plans[0].id, "a");
  for (const patch of [{ search: "x".repeat(121) }, { status: "invalid" }, { page: 0 }, { page: 100001 }, { limit: 0 }, { limit: 101 }]) {
    assert.throws(() => filterPlans(plans, { ...query, ...patch }, false));
  }
});

test("date-only formatting rejects rollover dates and unknown values never become zero", () => {
  assert.equal(formatDate("2027-01-01"), "01 Jan 2027");
  assert.equal(formatDate("2028-02-29"), "29 Feb 2028");
  for (const value of ["2027-02-29", "2027-02-31", "2027-13-01", "2027-01-01T00:00:00Z", ""]) assert.equal(formatDate(value), "Unavailable");
  assert.equal(countText(0), "0");
  for (const value of [null, undefined, NaN, -1, 0.5]) assert.equal(countText(value), "Unavailable");
});

test("URL state round-trips filters/pagination without accepting unsafe destinations", () => {
  const query = { search: "bank & delivery", status: "active", page: 2, limit: 2 };
  const href = planListHref(query);
  assert.deepEqual({ ...readPlanQuery(new URLSearchParams(href.split("?")[1])) }, query);
  assert.match(planDetailHref("a/b?", query), /^\/hr\/goals\/plans\/a%2Fb%3F\?/);
  const malformed = readPlanQuery(new URLSearchParams("status=bad&page=-2&limit=999&returnTo=https://example.com"));
  assert.deepEqual({ ...malformed }, { ...defaultPlanQuery });
  assert.equal(planListHref(defaultPlanQuery), "/hr/goals/plans");
});

test("prototype adapter returns independent records and rejects missing and aborted details", async () => {
  const first = await adapter.detail("demo-plan", signal());
  first.title = "Changed";
  assert.equal((await adapter.detail("demo-plan", signal())).title, "Banking Application Delivery");
  const plans = getPrototypePlans(); plans[0].graceDays = 999;
  assert.equal((await adapter.detail("demo-plan", signal())).graceDays, 5);
  await assert.rejects(adapter.detail("unknown", signal()));
  const controller = new AbortController(); controller.abort();
  await assert.rejects(adapter.detail("demo-plan", controller.signal));
  await assert.rejects(adapter.list(defaultPlanQuery, controller.signal));
});

test("UI 01 and UI 02 share IDs, metadata and counts without fabricated objective records", async () => {
  const plans = getPrototypePlans();
  const overview = await loadDemoOverview(null, signal());
  assert.equal(overview.plans.length, 5);
  assert.equal(overview.summary.visibleObjectives, 6);
  assert.equal(overview.goals.length, 6);
  assert.equal(overview.summary.myActiveGoals, null);
  for (const plan of plans) {
    assert.equal(overview.plans.find(item => item.id === plan.id).title, plan.title);
    const selected = await loadDemoOverview(plan.id, signal());
    assert.equal(selected.summary.visibleObjectives, plan.visibleObjectives);
    assert.equal(selected.goals.every(goal => goal.planId === plan.id), true);
  }
  assert.equal((await loadDemoOverview("demo-plan", signal())).summary.myActiveGoals, 1);
  const digital = await loadDemoOverview("demo-4", signal());
  assert.equal(digital.summary.averageVerifiedProgress, null);
  assert.equal(digital.summary.verifiedSampleSize, 0);
  assert.equal(digital.goals.length, 0);
});

test("list renders preview, full summaries and a disabled creation placeholder", async () => {
  const app = mount("plans.tsx", listProps());
  assert.match(app.html(), /Loading Goal Plans/);
  await app.settle();
  const html = app.html();
  assert.match(html, /Interactive prototype/);
  assert.match(html, /5 matching plans/);
  assert.equal((html.match(/aria-label="View plan:/g) ?? []).length, 5);
  const create = app.find(button("+ Create Goal Plan"));
  assert.equal(create.props.disabled, true);
  assert.equal(create.props.title, "Available in UI 03");
  assert.equal(create.props.onClick, undefined);
  assert.equal(app.find(button("Previous")).props.disabled, true);
  assert.equal(app.find(button("Next")).props.disabled, true);
  app.unmount();
});

test("search/status changes reset the page, retain focus controls and debounce obsolete queries", async () => {
  const calls = [];
  const tracking = { ...adapter, list: (query, abortSignal) => { calls.push(query); return adapter.list(query, abortSignal); } };
  const app = mount("plans.tsx", listProps({ adapter: tracking, query: { ...defaultPlanQuery, page: 2 }, onQueryChange: query => app.render({ query }) }));
  app.find(node => node.type === "input").props.onChange({ target: { value: "Banking" } });
  app.find(node => node.type === "input").props.onChange({ target: { value: "Delivery" } });
  await app.settle();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].search, "Delivery");
  assert.equal(calls[0].page, 1);
  app.find(button("Active")).props.onClick(); await app.settle();
  assert.equal(calls[1].status, "active");
  assert.match(app.html(), /1 matching plan/);
  app.unmount();
});

test("pagination moves across filtered results and clear filters restores the population", async () => {
  const app = mount("plans.tsx", listProps({ query: { ...defaultPlanQuery, limit: 2 }, onQueryChange: query => app.render({ query }) }));
  await app.settle(); app.find(button("Next")).props.onClick(); await app.settle();
  assert.match(app.html(), /Page 2 of 3/);
  app.find(node => node.type === "input").props.onChange({ target: { value: "no match" } }); await app.settle();
  assert.match(app.html(), /No matching Goal Plans/);
  app.find(button("Clear filters")).props.onClick(); await app.settle();
  assert.match(app.html(), /5 matching plans/);
  app.render({ query: { ...defaultPlanQuery, page: 10 } }); await app.settle();
  assert.match(app.html(), /No plans on this page/);
  app.find(button("First page")).props.onClick(); await app.settle();
  assert.match(app.html(), /Page 1 of 1/);
  app.unmount();
});

test("a genuinely empty catalogue stays empty and missing counts stay unavailable", async () => {
  const empty = { ...adapter, list: async query => filterPlans([], query, false) };
  const app = mount("plans.tsx", listProps({ adapter: empty })); await app.settle();
  assert.match(app.html(), /No Goal Plans yet/);
  assert.doesNotMatch(app.html(), /Banking/);
  const plans = getPrototypePlans(); plans[0].visibleObjectives = null;
  app.render({ adapter: { ...adapter, list: async query => filterPlans(plans, query, false) } }); await app.settle();
  assert.match(app.html(), /Visible objectives unavailable/);
  app.unmount();
});

test("list errors and response mismatches show retry without a sample fallback", async () => {
  for (const list of [() => { throw new Error("Private details"); }, async query => ({ ...(await adapter.list(query, signal())), pagination: { page: 9, limit: 6, total: 5 } })]) {
    const app = mount("plans.tsx", listProps({ adapter: { ...adapter, list } })); await app.settle();
    assert.match(app.html(), /Unable to load Goal Plans/);
    assert.doesNotMatch(app.html(), /Banking|Private details/);
    app.unmount();
  }
  let fail = true;
  const app = mount("plans.tsx", listProps({ adapter: { ...adapter, list: (...args) => fail ? Promise.reject(new Error()) : adapter.list(...args) } })); await app.settle();
  fail = false; app.find(button("Retry")).props.onClick(); app.render(); await app.settle();
  assert.match(app.html(), /Banking/); app.unmount();
});

test("obsolete list successes/failures and unmounted requests cannot update the current page", async () => {
  for (const fails of [false, true]) {
    const pending = deferred(); let aborted;
    const app = mount("plans.tsx", listProps({ adapter: { ...adapter, list: (_, abortSignal) => { aborted = abortSignal; return pending.promise; } } }));
    await app.settle(); app.render({ adapter }); await app.settle();
    assert.equal(aborted.aborted, true);
    const updates = app.updates;
    if (fails) pending.reject(new Error()); else pending.resolve({});
    await app.settle(); assert.equal(app.updates, updates); assert.match(app.html(), /Banking/);
    app.unmount();
  }
  const pending = deferred();
  const app = mount("plans.tsx", listProps({ adapter: { ...adapter, list: () => pending.promise } })); await app.settle();
  app.unmount(); const updates = app.updates; pending.resolve({}); await app.settle();
  assert.equal(app.updates, updates);
});

test("create needs both a working callback and capability; detail buttons respect each record", async () => {
  const plans = getPrototypePlans(); plans[0].canViewDetails = false;
  const data = filterPlans(plans, defaultPlanQuery, false);
  let viewed, created = false;
  const app = mount("plans.tsx", listProps({ adapter: { ...adapter, list: async () => data }, onCreate: () => { created = true; }, onView: id => { viewed = id; } }));
  await app.settle(); assert.doesNotMatch(app.html(), /\+ Create Goal Plan|aria-label="View plan: Banking/);
  app.find(node => node.props["aria-label"] === "View plan: Digital Transformation").props.onClick();
  assert.equal(viewed, "demo-4");
  data.access.createPlan = true; app.render();
  assert.equal(app.find(button("+ Create Goal Plan")).props.disabled, false);
  app.find(button("+ Create Goal Plan")).props.onClick();
  assert.equal(created, true);
  app.render({ onCreate: undefined });
  assert.equal(app.find(button("+ Create Goal Plan")).props.disabled, true);
  app.unmount();
});

test("details render policies, zero grace and read-only lifecycle for every status", async () => {
  let back = false;
  const app = mount("plan-detail.tsx", { id: "demo-plan", adapter, onBack: () => { back = true; }, prototype: true });
  assert.match(app.html(), /Loading Goal Plan/); await app.settle();
  assert.match(app.html(), /Independent approval/); assert.match(app.html(), /5 days/);
  assert.match(app.html(), /aria-current="step"><strong>active/);
  assert.doesNotMatch(app.html(), /<button[^>]*>(Activate|Close|Archive|Edit)/);
  for (const [id, status] of [["demo-2", "draft"], ["demo-3", "closed"], ["demo-5", "archived"]]) {
    app.render({ id }); assert.doesNotMatch(app.html(), /Banking/); await app.settle();
    assert.match(app.html(), new RegExp(`aria-current="step"><strong>${status}`));
    assert.match(app.html(), /0 days/);
  }
  app.find(button("All Goal Plans")).props.onClick(); assert.equal(back, true);
  app.unmount();
});

test("details distinguish null policies from a restricted exemption and zero", async () => {
  const plan = await adapter.detail("demo-plan", signal());
  plan.approvalRequired = null; plan.graceDays = null; plan.version = null; plan.visibleObjectives = null;
  const app = mount("plan-detail.tsx", { id: plan.id, adapter: { ...adapter, detail: async () => plan }, onBack() {} }); await app.settle();
  assert.equal((app.html().match(/<dd>Unavailable<\/dd>/g) ?? []).length, 4);
  plan.approvalRequired = false; plan.graceDays = 0; plan.visibleObjectives = 0; plan.version = 1;
  app.render(); assert.match(app.html(), /Configured exemption \(policy restricted\)/); assert.match(app.html(), /0 days/);
  app.unmount();
});

test("missing, denied and mismatched details share a non-disclosing error with retry/back", async () => {
  const plan = await adapter.detail("demo-plan", signal());
  for (const detail of [() => { throw new Error("Private record"); }, async () => ({ ...plan, canViewDetails: false }), async () => ({ ...plan, id: "other" })]) {
    const app = mount("plan-detail.tsx", { id: "demo-plan", adapter: { ...adapter, detail }, onBack() {} }); await app.settle();
    assert.match(app.html(), /Plan unavailable/); assert.doesNotMatch(app.html(), /Private record|Banking/);
    app.find(button("Retry")); app.find(button("All Goal Plans")); app.unmount();
  }
});

test("detail retry and ID changes cancel old responses and ignore success/failure after cleanup", async () => {
  let fail = true;
  const retryAdapter = { ...adapter, detail: (...args) => fail ? Promise.reject(new Error()) : adapter.detail(...args) };
  const retryApp = mount("plan-detail.tsx", { id: "demo-plan", adapter: retryAdapter, onBack() {} }); await retryApp.settle();
  fail = false; retryApp.find(button("Retry")).props.onClick(); retryApp.render(); await retryApp.settle();
  assert.match(retryApp.html(), /Banking/); retryApp.unmount();
  for (const fails of [false, true]) {
    const pending = deferred(); let aborted;
    const slowAdapter = { ...adapter, detail: (id, abortSignal) => id === "demo-plan" ? (aborted = abortSignal, pending.promise) : adapter.detail(id, abortSignal) };
    const app = mount("plan-detail.tsx", { id: "demo-plan", adapter: slowAdapter, onBack() {} }); await app.settle();
    app.render({ id: "demo-2" }); await app.settle(); assert.equal(aborted.aborted, true);
    const updates = app.updates;
    if (fails) pending.reject(new Error()); else pending.resolve(await adapter.detail("demo-plan", signal()));
    await app.settle(); assert.equal(app.updates, updates); assert.match(app.html(), /Employee Development 2027/);
    app.unmount();
  }
});

test("Goal Plans remains selected in the shared sidebar on a direct detail URL", () => {
  const Sidebar = modules({ react: { useState: () => [null, () => {}] } })("sidebar-menu.tsx").default;
  const html = renderToStaticMarkup(Sidebar({ currentPath: "/hr/goals/plans/demo-plan", onNavigate() {} }));
  assert.match(html, /href="\/hr\/goals\/plans" aria-current="page"/);
  assert.equal((html.match(/aria-current="page"/g) ?? []).length, 1);
  assert.doesNotMatch(html, /href="\/hr\/goals\/(approvals|verification|plans\/create)/);
});

test("store revision refreshes mounted list data without changing its filters", async () => {
  const plans = getPrototypePlans();
  const changing = { ...adapter, list: async query => filterPlans(plans, query, true) };
  const query = { ...defaultPlanQuery, status: "draft" };
  const app = mount("plans.tsx", listProps({ adapter: changing, query })); await app.settle();
  assert.match(app.html(), /1 matching plan/);
  plans.push({ ...plans[1], id: "new-draft", title: "New draft" });
  app.render({ refreshKey: 1 });
  assert.match(app.html(), /Loading Goal Plans/);
  await app.settle();
  assert.match(app.html(), /2 matching plans/);
  assert.match(app.html(), /New draft/);
  app.unmount();
});
