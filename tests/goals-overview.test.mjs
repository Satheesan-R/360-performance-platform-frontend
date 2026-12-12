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

// Use the repository's Node/TypeScript test tooling, with no new test dependency.
function modules(hooks = React) {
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
      exports, AbortController, structuredClone,
      require(name) {
        if (name === "react") return hooks;
        if (name === "next/link") return { default: ({ children, ...props }) => React.createElement("a", props, children) };
        if (name.endsWith(".css")) return { default: new Proxy({}, { get: (_, key) => String(key) }) };
        if (name.startsWith("./")) return load(`${name}.ts`);
        return require(name);
      },
    }, { filename: absolute });
    return exports;
  }
  return load;
}

// A small hook driver controls effect completion without timers or a browser shim.
// Elements themselves are rendered by React, so text and ARIA checks inspect real markup.
function mount(props) {
  const state = [], effects = [];
  let stateIndex = 0, effectIndex = 0;
  let pending = [];
  let tree;
  let updates = 0;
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
  const Component = modules(hooks)("overview.tsx").default;
  const driver = {
    render(next = {}) {
      props = { ...props, ...next };
      stateIndex = 0; effectIndex = 0;
      tree = Component(props);
      const callbacks = pending; pending = [];
      callbacks.forEach(callback => callback());
      return driver;
    },
    async settle() { await new Promise(resolve => setImmediate(resolve)); return driver.render(); },
    html() { return renderToStaticMarkup(tree); },
    find(predicate) {
      function walk(node) {
        if (!React.isValidElement(node)) return undefined;
        if (predicate(node)) return node;
        for (const child of React.Children.toArray(node.props.children)) {
          const match = walk(child);
          if (match) return match;
        }
      }
      const match = walk(tree);
      assert.ok(match, "Expected element was not found");
      return match;
    },
    unmount() { effects.forEach(effect => effect.cleanup?.()); },
    get updates() { return updates; },
  };
  return driver.render();
}

const loadModule = modules();
const { formatProgress, formatCount, pendingTotal, label, validatePlanContext } = loadModule("overview-utils.ts");
const { loadDemoOverview } = loadModule("overview.fixture.ts");
const sample = () => loadDemoOverview(null, new AbortController().signal);

test("UI 09 Overview approval summary comes from the authorized shared workflow", async () => {
  const m = modules(), store = m("prototype-plans.ts").prototypePlanStore;
  store.setContext("hr:overview", { id: "hr-user", role: "hr" });
  const data = await m("overview.fixture.ts").loadDemoOverview("demo-plan", new AbortController().signal);
  assert.equal(data.summary.pendingDecisions.approvals, 0); assert.equal(data.access.decisionPages.approvals, true);
  store.setContext(null); const denied = await m("overview.fixture.ts").loadDemoOverview(null, new AbortController().signal);
  assert.equal(denied.access.decisionPages.approvals, false); assert.equal(denied.summary.pendingDecisions.approvals, null);
});
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };

test("progress and counts distinguish zero, missing and malformed values", () => {
  assert.equal(formatProgress(0), "0%");
  assert.equal(formatProgress(292 / 6), "48.7%");
  for (const value of [null, NaN, Infinity, -1, 101]) assert.equal(formatProgress(value), "Unavailable");
  for (const value of [null, undefined, NaN, -1, 0.5]) assert.equal(formatCount(value), "Unavailable");
  assert.equal(formatCount(0), "0");
  assert.equal(pendingTotal({ approvals: 1, verification: 2, completion: 0 }), 3);
  assert.equal(pendingTotal({ approvals: 0, verification: 2, completion: null }), null);
  assert.equal(label("changes_requested"), "Changes requested");
  assert.equal(label(null), "Unavailable");
});

test("preview adapter returns isolated records and rejects unknown or aborted selection", async () => {
  const data = await sample();
  data.goals[0].title = "Changed";
  assert.equal((await sample()).goals[0].title, "Deliver a secure banking application");
  assert.equal((await loadDemoOverview("demo-plan", new AbortController().signal)).selectedPlanId, "demo-plan");
  await assert.rejects(loadDemoOverview("other", new AbortController().signal));
  const controller = new AbortController(); controller.abort();
  await assert.rejects(loadDemoOverview(null, controller.signal));
});

test("loading resolves to summary, separate lifecycle/approval and labelled progress bars", async () => {
  const app = mount({ load: loadDemoOverview, preview: true });
  assert.match(app.html(), /role="status"/);
  await app.settle();
  const html = app.html();
  assert.match(html, /Design preview · sample data/);
  assert.match(html, /48.7%/);
  assert.match(html, /6 measurable goals · not a rating/);
  assert.match(html, /Draft · Pending/);
  assert.match(html, /Completed · Approved/);
  assert.equal((html.match(/role="progressbar"/g) ?? []).length, 12);
  assert.match(html, /Verified progress: Develop the authentication module/);
  assert.match(html, /aria-valuenow="0"/);
  assert.doesNotMatch(html, /href="\/hr\/goals\/(approvals|verification|completion)/);
  app.unmount();
});

test("summary uses complete-population values and supports multiple active plans", async () => {
  const data = await sample();
  data.summary.visibleObjectives = 90;
  data.summary.averageVerifiedProgress = 73;
  data.summary.verifiedSampleSize = 80;
  data.plans.push({ ...data.plans[0], id: "second", title: "Second active plan" });
  data.plans.push({ ...data.plans[0], id: "closed", title: "Closed plan", status: "closed" });
  const app = mount({ load: async () => data }); await app.settle();
  const html = app.html();
  assert.match(html, /Showing 6 of 90 visible objectives/);
  assert.match(html, /73%/);
  assert.match(html, /80 measurable goals/);
  assert.match(html, /<strong>Second active plan<\/strong>/);
  assert.doesNotMatch(html, /<strong>Closed plan<\/strong>/);
  app.unmount();
});

test("plan changes clear old content, pass selection and cancel the previous request", async () => {
  const calls = [];
  const data = await sample();
  const app = mount({ load: async (planId, signal) => { calls.push({ planId, signal }); return { ...data, selectedPlanId: planId }; } });
  await app.settle();
  app.find(node => node.type === "select").props.onChange({ target: { value: "demo-plan" } });
  app.render();
  assert.match(app.html(), /Loading dashboard/);
  assert.doesNotMatch(app.html(), /Deliver a secure/);
  await app.settle();
  assert.equal(calls[0].signal.aborted, true);
  assert.equal(calls[1].planId, "demo-plan");
  assert.match(app.html(), /option value="demo-plan" selected/);
  app.find(node => node.type === "select").props.onChange({ target: { value: "" } });
  app.render(); await app.settle();
  assert.equal(calls[2].planId, null);
  app.unmount();
});

test("stale success and failure cannot replace a newer load or update after unmount", async () => {
  for (const fails of [false, true]) {
    const pending = deferred(); let signal;
    const app = mount({ load: (_, abortSignal) => { signal = abortSignal; return pending.promise; } });
    await app.settle();
    app.render({ load: loadDemoOverview }); await app.settle();
    assert.equal(signal.aborted, true);
    const updates = app.updates;
    if (fails) pending.reject(new Error("Old request"));
    else pending.resolve({ ...(await sample()), summary: { visibleObjectives: 999 } });
    await app.settle();
    assert.equal(app.updates, updates);
    assert.match(app.html(), /48.7%/);
    app.unmount();
  }
  const pending = deferred();
  const app = mount({ load: () => pending.promise }); await app.settle();
  app.unmount(); const updates = app.updates;
  pending.resolve(await sample()); await app.settle();
  assert.equal(app.updates, updates);
});

test("errors expose retry without sample fallback; selected errors offer all plans", async () => {
  let fail = true;
  const data = await sample();
  const app = mount({ load: async planId => {
    if (fail || planId !== null) throw new Error("Private server details");
    return data;
  } });
  await app.settle();
  assert.match(app.html(), /role="alert"/);
  assert.doesNotMatch(app.html(), /Banking|Private server details/);
  fail = false;
  app.find(node => node.type === "button" && node.props.children === "Retry").props.onClick();
  app.render(); await app.settle();
  assert.match(app.html(), /Banking Application Delivery/);
  app.find(node => node.type === "select").props.onChange({ target: { value: "demo-plan" } });
  app.render(); await app.settle();
  app.find(node => node.type === "button" && node.props.children === "All plans").props.onClick();
  app.render(); await app.settle();
  assert.match(app.html(), /48.7%/);
  app.unmount();
});

test("synchronous loader failures and mismatched response contexts are errors", async () => {
  const data = await sample();
  for (const load of [() => { throw new Error("Sync failure"); }, async () => ({ ...data, selectedPlanId: "wrong" })]) {
    const app = mount({ load }); await app.settle();
    assert.match(app.html(), /Dashboard unavailable/);
    app.unmount();
  }
  assert.throws(() => validatePlanContext({ ...data, selectedPlanId: "missing" }, "missing"));
  assert.throws(() => validatePlanContext({ ...data, selectedPlanId: "demo-plan", goals: [{ ...data.goals[0], planId: "other" }] }, "demo-plan"));
});

test("empty and unavailable data stay explicit and never render invalid progress bars", async () => {
  const data = await sample();
  data.plans = []; data.goals = [];
  data.summary = { ...data.summary, visibleObjectives: 0, myActiveGoals: 0, averageVerifiedProgress: null, verifiedSampleSize: 0 };
  const app = mount({ load: async () => data }); await app.settle();
  assert.match(app.html(), /No active plans in this view/);
  assert.match(app.html(), /No visible objectives in this view/);
  assert.match(app.html(), /Showing 0 of 0 visible objectives/);
  app.unmount();
  const missing = await sample();
  missing.summary.visibleObjectives = null; missing.summary.myActiveGoals = null;
  missing.summary.averageVerifiedProgress = null; missing.summary.verifiedSampleSize = 0;
  missing.goals.forEach(goal => { goal.reportedProgress = null; goal.verifiedProgress = NaN; });
  const other = mount({ load: async () => missing }); await other.settle();
  assert.match(other.html(), /Total unavailable/);
  assert.doesNotMatch(other.html(), /role="progressbar"/);
  assert.doesNotMatch(other.html(), /NaN%/);
  other.unmount();
});

test("links require both permission and a destination, including per-record permissions", async () => {
  const data = await sample();
  data.plans.forEach(plan => { plan.canViewDetails = false; });
  const destinations = { createPlan: "/mounted/plan", createGoal: "/mounted/goal", proposeGoal: "/mounted/propose", plan: () => "/mounted/details", goal: id => `/mounted/${id}`, decisions: { approvals: "/mounted/approvals", verification: "/mounted/verification" } };
  const app = mount({ load: async () => data, destinations }); await app.settle();
  assert.doesNotMatch(app.html(), /href="\/mounted/);
  data.access.createPlan = true; data.access.createGoal = true; data.access.proposeGoal = true;
  data.access.decisionPages.approvals = true;
  data.plans[0].canViewDetails = true; data.goals[0].canViewDetails = true;
  app.render();
  const html = app.html();
  for (const destination of ["plan", "goal", "propose", "details", "org", "approvals"]) assert.match(html, new RegExp(`href="/mounted/${destination}"`));
  assert.doesNotMatch(html, /href="\/mounted\/(dept|verification)"/);
  app.render({ destinations: {} });
  assert.doesNotMatch(app.html(), /href="\/mounted/);
  app.unmount();
});

test("sidebar exposes implemented routes, highlights the current route and collapses", () => {
  let expanded = null;
  const Sidebar = modules({ useState: () => [expanded, value => { expanded = value; }] })("sidebar-menu.tsx").default;
  const props = { currentPath: "/hr/goals/overview", onNavigate() {} };
  const tree = Sidebar(props);
  const html = renderToStaticMarkup(tree);
  assert.match(html, /href="\/hr\/goals\/overview" aria-current="page"/);
  assert.match(html, /href="\/hr\/goals"/);
  assert.match(html, /href="\/employee\/goals\/progress-reports"/);
  assert.doesNotMatch(html, /aria-disabled="true"/);
  assert.equal((html.match(/href=/g) ?? []).length, 12);
  assert.equal((html.match(/href="\/employee\/goals\/progress-reports"/g) ?? []).length, 1);
  assert.equal((html.match(/href="\/employee\/goals\/progress-history"/g) ?? []).length, 1);
  assert.equal((html.match(/href="\/employee\/goals\/completion-requests"/g) ?? []).length, 1);
  assert.equal((html.match(/href="\/employee\/goals\/verification"/g) ?? []).length, 1);
  assert.match(html, /href="\/hr\/goals\/alignment"/);
  tree.props.children[0].props.onClick();
  assert.match(renderToStaticMarkup(Sidebar(props)), /id="goals-submenu" hidden/);
});

test("store revision refreshes Overview while preserving the selected plan", async () => {
  const calls = [];
  const app = mount({ load: async (planId, signal) => {
    calls.push({ planId, signal });
    return { ...(await sample()), selectedPlanId: planId };
  } });
  await app.settle();
  app.find(node => node.type === "select").props.onChange({ target: { value: "demo-plan" } });
  app.render(); await app.settle();
  app.render({ refreshKey: 1 }); await app.settle();
  assert.equal(calls.length, 3);
  assert.equal(calls[2].planId, "demo-plan");
  assert.equal(calls[1].signal.aborted, true);
  assert.match(app.html(), /option value="demo-plan" selected/);
  app.unmount();
});
