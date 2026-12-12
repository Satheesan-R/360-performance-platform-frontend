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
        if (name === "react") return overrides.react ?? React;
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
  const state = [], refs = [], effects = [], events = new Map();
  let si = 0, ri = 0, ei = 0, pending = [], tree, updates = 0, confirmations = 0, confirm = true;
  class Element { closest() { return { href: "http://localhost/elsewhere", target: "", hasAttribute: () => false }; } }
  const hooks = {
    useId: () => "create-objective-test",
    useState(initial) { const i = si++; if (!(i in state)) state[i] = typeof initial === "function" ? initial() : initial; return [state[i], next => { updates++; state[i] = typeof next === "function" ? next(state[i]) : next; }]; },
    useRef(initial) { const i = ri++; if (!(i in refs)) refs[i] = { current: initial }; return refs[i]; },
    useEffect(callback, deps) { const i = ei++; if (!effects[i] || deps.some((value, j) => value !== effects[i].deps[j])) pending.push(() => { effects[i]?.cleanup?.(); effects[i] = { deps, cleanup: callback() }; }); },
  };
  const load = modules({ react: hooks, Element,
    window: { location: { href: "http://localhost/create" }, confirm() { confirmations++; return confirm; }, addEventListener: (name, cb) => events.set(name, cb), removeEventListener: name => events.delete(name) },
    document: { addEventListener: (name, cb) => events.set(name, cb), removeEventListener: name => events.delete(name) },
  });
  const Component = load("create-objective-form.tsx").default;
  const app = {
    render(next = {}) { props = { ...props, ...next }; si = ri = ei = 0; tree = Component(props); const callbacks = pending; pending = []; callbacks.forEach(cb => cb()); return app; },
    async settle() { await new Promise(resolve => setImmediate(resolve)); return app.render(); },
    find(predicate) {
      function walk(node) { if (!React.isValidElement(node)) return; if (predicate(node)) return node; for (const child of React.Children.toArray(node.props.children)) { const found = walk(child); if (found) return found; } }
      const found = walk(tree); assert.ok(found, "Expected element was not found"); return found;
    },
    fill(name, value) { app.find(node => node.props.name === name).props.onChange({ target: { value } }); return app.render(); },
    html: () => renderToStaticMarkup(tree),
    submit() { const promise = app.find(node => node.type === "form").props.onSubmit({ preventDefault() {} }); app.render(); return promise; },
    button(text) { return app.find(node => node.type === "button" && node.props.children === text); },
    unmount() { effects.forEach(effect => effect.cleanup?.()); },
    confirm(value) { confirm = value; },
    unload() { let prevented = false; events.get("beforeunload")?.({ preventDefault() { prevented = true; } }); return prevented; },
    link() { let prevented = false; events.get("click")?.({ button: 0, target: new Element(), preventDefault() { prevented = true; }, stopImmediatePropagation() {} }); return prevented; },
    get confirmations() { return confirmations; }, get updates() { return updates; },
  };
  return app.render();
}

const load = modules();
const { createPrototypePlanStore } = load("prototype-plans.ts");
const { initialFields, validate, toInput, isDraftReceipt } = load("create-objective-validation.ts");
const { creationOptions } = load("prototype-goal-eligibility.ts");
const { getPrototypeObjectiveSeed } = load("prototype-objectives.ts");
const signal = () => new AbortController().signal;
const assign = { mode: "assign", planId: "demo-plan", scope: "department", title: "Deliver a new outcome", description: "", departmentId: "dep_eng", ownerId: "emp_manager", parentId: "org" };
const fields = patch => ({ ...initialFields("assign"), ...assign, ...patch });
const query = patch => ({ mode: "assign", planId: "demo-plan", scope: "department", departmentId: "dep_eng", teamId: "", ownerId: "emp_manager", ...patch });
const props = overrides => ({ adapter: createPrototypePlanStore().objectiveCreateAdapter, prototype: true, onDone() {}, onCancel() {}, ...overrides });
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
async function ready(app) {
  await app.settle(); app.fill("title", "Deliver a new outcome");
  app.fill("planId", "demo-plan"); await app.settle();
  app.fill("scope", "department"); await app.settle();
  app.fill("departmentId", "dep_eng"); await app.settle();
  app.fill("ownerId", "emp_manager"); await app.settle();
  app.fill("parentId", "org"); return app;
}

test("draft creation updates the same collection, Plan counts and one revision without changing a parent", async () => {
  const store = createPrototypePlanStore(); let notifications = 0; store.subscribe(() => notifications++);
  const parent = store.getObjectives().find(goal => goal.id === "org");
  const row = await store.objectiveCreateAdapter.create(assign);
  assert.equal(row.status, "draft"); assert.equal(row.approval, "not_submitted"); assert.equal(row.reportedProgress, 0); assert.equal(row.verifiedProgress, null);
  assert.equal(row.aggregationMode, "own_key_results"); assert.equal(row.version, 1); assert.equal("keyResults" in row, false);
  assert.equal(store.getObjectives().length, 7); assert.equal(store.getPlans().find(plan => plan.id === "demo-plan").visibleObjectives, 7);
  assert.equal(notifications, 1); assert.deepEqual(store.getObjectives().find(goal => goal.id === "org"), parent);
});

test("all four scopes support only eligible broader parents, including skipped levels and justified standalone", async () => {
  for (const [scope, ownerId, unit, parents] of [
    ["organization", "emp_hr", {}, []], ["department", "emp_manager", { departmentId: "dep_eng" }, ["org"]],
    ["team", "emp_lead", { teamId: "team_backend" }, ["org", "dept"]], ["individual", "emp_a", {}, ["org", "dept", "team"]],
  ]) {
    const store = createPrototypePlanStore(); const adapter = store.objectiveCreateAdapter;
    const opts = await adapter.options(query({ scope, ownerId, departmentId: "", ...unit }), signal());
    assert.deepEqual(Array.from(opts.parents, parent => parent.id), parents);
    const base = { mode: "assign", planId: "demo-plan", title: scope, description: "", scope, ownerId, ...unit };
    const root = scope === "organization";
    await adapter.create({ ...base, ...(root ? {} : { standaloneReason: "A justified independent outcome" }) });
    if (!root) await adapter.create({ ...base, parentId: "org" });
  }
});

test("UI 01, UI 02 and UI 04 observe the same new draft and preserve verified null versus zero", async () => {
  const local = modules(); const store = local("prototype-plans.ts").prototypePlanStore;
  const { loadDemoOverview } = local("overview.fixture.ts");
  const before = await loadDemoOverview("demo-plan", signal());
  const row = await store.objectiveCreateAdapter.create(assign);
  const overview = await loadDemoOverview("demo-plan", signal());
  assert.equal(overview.summary.visibleObjectives, before.summary.visibleObjectives + 1);
  assert.equal(overview.summary.averageVerifiedProgress, before.summary.averageVerifiedProgress);
  assert.equal(overview.goals.find(goal => goal.id === row.id).verifiedProgress, null);
  assert.equal((await store.plansAdapter.detail(row.planId, signal())).visibleObjectives, 7);
  const list = await store.objectivesAdapter.list({ search: row.title, planId: "all", scope: "all", status: "all", approval: "all", page: 1, limit: 5 }, signal());
  assert.equal(list.objectives[0].id, row.id); assert.equal(list.summary.draft, 2);
});

test("closed/archived/inaccessible Plans, units and ineligible owners are rejected before writing", async () => {
  const store = createPrototypePlanStore();
  for (const patch of [{ planId: "demo-3" }, { planId: "demo-5" }, { planId: "unknown" }, { departmentId: "other" }, { ownerId: "emp_hr" }, { teamId: "team_backend" }, { scope: "organization" }]) {
    await assert.rejects(store.objectiveCreateAdapter.create({ ...assign, ...patch }), error => error.definitelyNotWritten === true);
  }
  assert.equal(store.getObjectives().length, 6);
  assert.deepEqual(Array.from((await store.objectiveCreateAdapter.options(query(), signal())).plans, plan => plan.id), ["demo-plan", "demo-2", "demo-4"]);
});

test("parent eligibility rejects wrong Plan, completed/cancelled, hidden, same scope, wrong unit and corrupt ancestry", () => {
  const plans = createPrototypePlanStore().getPlans();
  for (const patch of [{ planId: "demo-2" }, { status: "completed" }, { status: "cancelled" }, { canViewDetails: false }, { scope: "individual" }, { departmentId: "dep_other" }, { parentId: "missing" }, { parentId: "team" }, { ownerId: "missing" }]) {
    const goals = getPrototypeObjectiveSeed().map(goal => goal.id === "dept" ? { ...goal, ...patch } : goal);
    const opts = creationOptions(query({ scope: "individual", departmentId: "", ownerId: "emp_a" }), plans, goals, null, { assign: true, propose: false });
    assert.equal(opts.parents.some(parent => parent.id === "dept"), false, JSON.stringify(patch));
    if (patch.parentId) assert.equal(opts.parents.some(parent => parent.id === "team"), false);
  }
});

test("proposal derives the synthetic Employee from current account, locks Individual and rejects spoofed payloads", async () => {
  const store = createPrototypePlanStore(); store.setContext("employee:a", { id: "account-a", email: "a@example.test", role: "employee" });
  const adapter = store.objectiveCreateAdapter;
  const opts = await adapter.options(query({ mode: "propose", scope: "individual", departmentId: "", ownerId: "prototype-self" }), signal());
  assert.equal(opts.self.label, "a@example.test"); assert.equal(opts.self.id, "prototype-self");
  assert.deepEqual(Array.from(opts.scopes, scope => scope.id), ["individual"]);
  const proposal = { mode: "propose", planId: "demo-plan", scope: "individual", title: "My proposal", description: "", parentId: "team" };
  for (const patch of [{ ownerId: "emp_a" }, { ownerId: "prototype-self" }, { departmentId: "dep_eng" }, { teamId: "team_backend" }, { scope: "team" }, { mode: "assign", ownerId: "emp_a" }]) await assert.rejects(adapter.create({ ...proposal, ...patch }), error => error.definitelyNotWritten === true);
  const row = await adapter.create(proposal); assert.equal(row.ownerId, "prototype-self"); assert.notEqual(row.ownerId, "account-a");
  assert.equal(store.getObjectives().length, 1); assert.equal(store.getPlans().find(plan => plan.id === row.planId).visibleObjectives, 1);
  await assert.rejects(store.createAdapter.create({})); await assert.rejects(store.plansAdapter.list({}, signal()));
  const oldRead = adapter.options(query({ mode: "propose" }), signal());
  store.setContext("employee:b", { id: "account-b", email: "b@example.test", role: "employee" });
  await assert.rejects(oldRead, /session changed/); assert.equal(store.getObjectives().length, 0);
});

test("payload allowlist rejects identity, lifecycle, approval, progress, unknown fields and malformed values", async () => {
  const store = createPrototypePlanStore();
  for (const patch of [{ tenant: "x" }, { lifecycle: "active" }, { approval: "approved" }, { reportedProgress: 50 }, { version: "1" }, { title: 1 }, { description: null }, { ownerId: {} }, { mode: "invalid" }]) await assert.rejects(store.objectiveCreateAdapter.create({ ...assign, ...patch }), error => error.definitelyNotWritten === true);
  assert.equal(store.getObjectives().length, 6);
});

test("text boundaries trim, required units and parent/reason exclusivity remain enforced", async () => {
  const opts = await createPrototypePlanStore().objectiveCreateAdapter.options(query(), signal());
  for (const patch of [{ title: " " }, { title: "x".repeat(161) }, { description: "x".repeat(2001) }, { parentId: "" }, { parentId: "", standaloneReason: "x".repeat(1001) }, { standaloneReason: "extra" }, { departmentId: "" }, { parentId: "dept" }]) assert.ok(validate(fields(patch), opts), JSON.stringify(patch).slice(0, 60));
  const input = toInput(fields({ title: " Outcome ", description: " detail ", parentId: "", standaloneReason: " reason " }), opts);
  assert.equal(input.title, "Outcome"); assert.equal(input.description, "detail"); assert.equal(input.standaloneReason, "reason");
  assert.equal("parentId" in input, false); assert.equal("status" in input, false);
});

test("a newly created UI 03 Plan is an eligible creation choice using its real shared identifier", async () => {
  const store = createPrototypePlanStore();
  const plan = await store.createAdapter.create({ title: "New plan", description: "", startDate: "2027-01-01", endDate: "2027-06-30", graceDays: 0, approvalRequired: true });
  const opts = await store.objectiveCreateAdapter.options(query({ planId: plan.id }), signal());
  assert.ok(opts.plans.some(choice => choice.id === plan.id)); assert.equal(opts.parents.length, 0);
  await store.objectiveCreateAdapter.create({ ...assign, planId: plan.id, parentId: undefined, standaloneReason: "Independent plan outcome" }).then(() => assert.fail("undefined properties are invalid"), error => assert.equal(error.definitelyNotWritten, true));
  const base = { ...assign }; delete base.parentId;
  const row = await store.objectiveCreateAdapter.create({ ...base, planId: plan.id, standaloneReason: "Independent plan outcome" });
  assert.equal(row.planTitle, plan.title); assert.equal(store.getPlans().find(item => item.id === plan.id).visibleObjectives, 1);
});

test("aborted reads, denied capabilities, logout and duplicate generated IDs never append", async () => {
  const store = createPrototypePlanStore(undefined, { createId: () => "org" });
  const controller = new AbortController(); controller.abort(); await assert.rejects(store.objectiveCreateAdapter.options(query(), controller.signal));
  await assert.rejects(store.objectiveCreateAdapter.create(assign), error => error.definitelyNotWritten === true);
  const denied = createPrototypePlanStore(undefined, { createGoal: false }); await assert.rejects(denied.objectiveCreateAdapter.create(assign));
  denied.setContext(null); await assert.rejects(denied.objectiveCreateAdapter.options(query(), signal())); await assert.rejects(denied.objectiveCreateAdapter.create(assign));
  assert.equal(store.getObjectives().length, 6);
});

test("notification failure after mutation is uncertain and leaves exactly one discoverable draft", async () => {
  const store = createPrototypePlanStore(); store.subscribe(() => { throw Error("notification failure"); });
  await assert.rejects(store.objectiveCreateAdapter.create(assign), error => !error.definitelyNotWritten);
  assert.equal(store.getObjectives().length, 7);
});

test("form renders reference sections, read-only defaults and accessible labels without an identity toggle", async () => {
  const app = mount(props()); await app.settle();
  const html = app.html(); for (const text of ["General information", "Scope and ownership", "Goal alignment", "Initial settings", "Not submitted", "Own Key Results", "0% · no KRs", "Unavailable"]) assert.ok(html.includes(text));
  assert.match(html, /for="create-objective-test-title"/); assert.doesNotMatch(html, /Assignment demo|Self-proposal demo/);
  assert.equal(app.button("Create Objective").props.disabled, true); app.unmount();
});

test("Plan, scope, unit and owner changes clear all downstream choices and prevent stale submission", async () => {
  const app = await ready(mount(props())); assert.equal(app.button("Create Objective").props.disabled, false);
  app.fill("ownerId", "emp_lead"); assert.equal(app.find(node => node.props.name === "parentId").props.value, ""); assert.equal(app.button("Create Objective").props.disabled, true);
  await app.settle(); app.fill("standaloneReason", "Reason"); app.fill("departmentId", ""); assert.equal(app.find(node => node.props.name === "ownerId").props.value, "");
  await app.settle(); app.fill("scope", "team"); assert.equal(app.find(node => node.props.name === "teamId").props.value, "");
  app.fill("planId", "demo-2"); assert.equal(app.find(node => node.props.name === "scope").props.value, ""); app.unmount();
});

test("obsolete option success and failure cannot replace a newer request even when abort is ignored", async () => {
  for (const fail of [false, true]) {
    const store = createPrototypePlanStore(), old = deferred(), requests = [];
    const adapter = { ...store.objectiveCreateAdapter, options(q, signal) { requests.push({ q, signal }); return requests.length === 1 ? old.promise : store.objectiveCreateAdapter.options(q, signal); } };
    const app = mount(props({ adapter })); await app.settle(); app.render({ refreshKey: 1 }); await app.settle();
    assert.equal(requests[0].signal.aborted, true);
    if (fail) old.reject(Error("old failure")); else old.resolve({}); await app.settle();
    assert.doesNotMatch(app.html(), /Unable to load/); assert.ok(app.html().includes("Banking Application Delivery")); app.unmount();
  }
});

test("read errors and synchronous option failures expose an explicit safe retry, without writing", async () => {
  const store = createPrototypePlanStore(); let reads = 0, writes = 0;
  const adapter = { options(q, signal) { if (++reads === 1) throw Error("offline"); return store.objectiveCreateAdapter.options(q, signal); }, async create() { writes++; } };
  const app = mount(props({ adapter })); await app.settle(); assert.match(app.html(), /Unable to load eligible choices/);
  app.button("Retry choices").props.onClick(); app.render(); await app.settle(); assert.doesNotMatch(app.html(), /Unable to load eligible choices/); assert.equal(writes, 0); app.unmount();
});

test("capability denial, empty choices and newly unavailable selections cannot submit", async () => {
  const store = createPrototypePlanStore();
  const denied = mount(props({ adapter: createPrototypePlanStore(undefined, { createGoal: false }).objectiveCreateAdapter })); await denied.settle(); assert.match(denied.html(), /Creation is not permitted/); denied.unmount();
  const app = await ready(mount(props()));
  app.render({ adapter: { ...store.objectiveCreateAdapter, async options(q, signal) { return { ...await store.objectiveCreateAdapter.options(q, signal), owners: [] }; } } });
  await app.settle(); assert.match(app.html(), /Selected option unavailable/); assert.equal(app.button("Create Objective").props.disabled, true); app.unmount();
});

test("proposal resolves authenticated self, omits owner and units from the write and uses the same form", async () => {
  const store = createPrototypePlanStore(); store.setContext("employee:a", { id: "account-a", email: "a@example.test", role: "employee" });
  let input;
  const adapter = { ...store.objectiveCreateAdapter, async create(value) { input = value; return store.objectiveCreateAdapter.create(value); } };
  const app = mount(props({ adapter, mode: "propose" })); await app.settle(); await app.settle();
  assert.equal(app.find(node => node.props.name === "scope").props.disabled, true); assert.match(app.html(), /readOnly=""/i);
  app.fill("title", "Personal outcome"); app.fill("planId", "demo-plan"); await app.settle(); app.fill("parentId", "team");
  await app.submit(); app.render(); assert.equal(input.mode, "propose"); for (const key of ["ownerId", "departmentId", "teamId"]) assert.equal(key in input, false);
  assert.match(app.html(), /Objective created/); app.unmount();
});

test("single-flight submission prevents duplicate clicks before React rerenders", async () => {
  const store = createPrototypePlanStore(), pending = deferred(); let writes = 0;
  const app = await ready(mount(props({ adapter: { ...store.objectiveCreateAdapter, create() { writes++; return pending.promise; } } })));
  const first = app.submit(), second = app.submit(); assert.equal(writes, 1);
  pending.resolve(await store.objectiveCreateAdapter.create(assign)); await Promise.all([first, second]); app.render(); assert.match(app.html(), /Objective created/); app.unmount();
});

test("definite rejection preserves input, refreshes choices and permits only an explicit later write", async () => {
  const store = createPrototypePlanStore(); let writes = 0;
  const adapter = { ...store.objectiveCreateAdapter, create(input) { if (++writes === 1) return Promise.reject({ definitelyNotWritten: true }); return store.objectiveCreateAdapter.create(input); } };
  const app = await ready(mount(props({ adapter }))); await app.submit(); app.render(); await app.settle();
  assert.match(app.html(), /Your input is preserved/); assert.equal(app.find(node => node.props.name === "title").props.value, assign.title); assert.equal(writes, 1);
  await app.submit(); app.render(); assert.equal(writes, 2); assert.match(app.html(), /Objective created/); app.unmount();
});

test("unknown failures and malformed receipts permanently block resubmission and allow list inspection", async () => {
  for (const malformed of [false, true]) {
    let writes = 0, checks = 0; const store = createPrototypePlanStore();
    const adapter = { ...store.objectiveCreateAdapter, async create() { writes++; if (!malformed) throw Error("timeout"); return {}; } };
    const app = await ready(mount(props({ adapter, onCheckObjectives() { checks++; } }))); await app.submit(); app.render();
    assert.match(app.html(), /outcome is uncertain/); await app.submit(); assert.equal(writes, 1);
    await app.button("Check Objectives").props.onClick(); assert.equal(checks, 1); app.unmount();
  }
});

test("saved receipt survives failed list/navigation and retry never calls create again", async () => {
  let writes = 0, opens = 0; const store = createPrototypePlanStore();
  const adapter = { ...store.objectiveCreateAdapter, create(input) { writes++; return store.objectiveCreateAdapter.create(input); } };
  const app = await ready(mount(props({ adapter, onDone() { if (++opens === 1) throw Error("refresh failed"); } })));
  await app.submit(); app.render(); await app.button("View Goal Details").props.onClick(); app.render(); assert.match(app.html(), /Objective was created. Refresh or navigation failed/);
  await app.button("View Goal Details").props.onClick(); app.render(); assert.equal(opens, 2); assert.equal(writes, 1); app.unmount();
});

test("cancel confirms dirty values, protects links/unload and handles failed cancellation navigation", async () => {
  let cancels = 0; const app = mount(props({ onCancel() { cancels++; throw Error("navigation failed"); } })); await app.settle();
  app.fill("title", "Unsaved"); assert.equal(app.unload(), true); app.confirm(false); assert.equal(app.link(), true);
  await app.button("Cancel").props.onClick(); assert.equal(cancels, 0); app.confirm(true); await app.button("Cancel").props.onClick(); app.render();
  assert.equal(cancels, 1); assert.match(app.html(), /Unable to open Objectives/); assert.equal(app.find(node => node.props.name === "title").props.value, "Unsaved"); app.unmount();
});

test("unmounted option requests and pending writes never set component state", async () => {
  const pending = deferred(); const store = createPrototypePlanStore();
  const app = await ready(mount(props({ adapter: { ...store.objectiveCreateAdapter, create: () => pending.promise } })));
  const saving = app.submit(); app.unmount(); const count = app.updates; pending.resolve(await store.objectiveCreateAdapter.create(assign)); await saving; assert.equal(app.updates, count);
  const request = deferred(); const loading = mount(props({ adapter: { ...store.objectiveCreateAdapter, options: () => request.promise } })); await loading.settle(); loading.unmount(); const before = loading.updates; request.resolve({}); await loading.settle(); assert.equal(loading.updates, before);
});

test("receipt validation rejects wrong defaults, relationships, progress and identity", async () => {
  const row = await createPrototypePlanStore().objectiveCreateAdapter.create(assign); assert.equal(isDraftReceipt(row, assign), true);
  for (const patch of [{ status: "active" }, { approval: "pending" }, { aggregationMode: "children" }, { verifiedProgress: 0 }, { reportedProgress: null }, { parentId: null }, { ownerId: "other" }, { version: 2 }]) assert.equal(isDraftReceipt({ ...row, ...patch }, assign), false);
});
test("UI 08 reuses the saved receipt for personal refresh and optional detail navigation without recreating", async () => {
  let writes = 0, personal = 0, details = 0; const store = createPrototypePlanStore();
  const app = await ready(mount(props({ adapter: { ...store.objectiveCreateAdapter, create(input) { writes++; return store.objectiveCreateAdapter.create(input); } },
    onDoneLabel: "Back to My Goals", onDone() { if (++personal === 1) throw Error("refresh failed"); }, onViewCreated() { details++; } })));
  await app.submit(); app.render(); await app.button("Back to My Goals").props.onClick(); app.render(); assert.match(app.html(), /Objective was created. Refresh or navigation failed/);
  await app.button("Back to My Goals").props.onClick(); app.render(); await app.button("View Goal Details").props.onClick();
  assert.equal(writes, 1); assert.equal(personal, 2); assert.equal(details, 1); app.unmount();
});
