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

// Deterministic hook driver with browser event stubs; markup is rendered by React.
function mount(props) {
  const state = [], refs = [], effects = [], events = new Map();
  let stateIndex = 0, refIndex = 0, effectIndex = 0, pending = [], tree, focused, updates = 0;
  let confirmation = true, confirmations = 0;
  class Element { constructor(link) { this.link = link; } closest() { return this.link; } }
  const fakeWindow = {
    location: { href: "http://localhost/hr/goals/plans/create", origin: "http://localhost", pathname: "/hr/goals/plans/create", search: "" },
    confirm() { confirmations++; return confirmation; },
    addEventListener: (name, callback) => events.set(`window:${name}`, callback),
    removeEventListener: name => events.delete(`window:${name}`),
  };
  const fakeDocument = {
    addEventListener: (name, callback) => events.set(`document:${name}`, callback),
    removeEventListener: name => events.delete(`document:${name}`),
  };
  const hooks = {
    useId: () => "create-plan-test",
    useState(initial) {
      const index = stateIndex++; if (!(index in state)) state[index] = initial;
      return [state[index], next => { updates++; state[index] = typeof next === "function" ? next(state[index]) : next; }];
    },
    useRef(initial) { const index = refIndex++; if (!(index in refs)) refs[index] = { current: initial }; return refs[index]; },
    useEffect(callback, dependencies) {
      const index = effectIndex++;
      if (!effects[index] || dependencies.some((value, i) => value !== effects[index].dependencies[i])) {
        pending.push(() => { effects[index]?.cleanup?.(); effects[index] = { dependencies, cleanup: callback() }; });
      }
    },
  };
  const load = modules({ react: hooks, window: fakeWindow, document: fakeDocument, Element });
  const Component = load("create-plan-form.tsx").default;
  const driver = {
    load,
    render(next = {}) {
      props = { ...props, ...next }; stateIndex = 0; refIndex = 0; effectIndex = 0;
      tree = Component(props); const callbacks = pending; pending = []; callbacks.forEach(callback => callback()); return driver;
    },
    html: () => renderToStaticMarkup(tree),
    find(predicate) {
      function walk(node) {
        if (!React.isValidElement(node)) return;
        if (predicate(node)) return node;
        for (const child of React.Children.toArray(node.props.children)) { const found = walk(child); if (found) return found; }
      }
      const found = walk(tree); assert.ok(found, "Expected element was not found"); return found;
    },
    fill(values) {
      for (const [name, value] of Object.entries(values)) {
        driver.find(node => ["input", "textarea"].includes(node.type) && node.props.name === name).props.onChange({ target: { value } }); driver.render();
      }
      return driver;
    },
    submit() {
      const promise = driver.find(node => node.type === "form").props.onSubmit({ preventDefault() {}, currentTarget: { querySelector: selector => ({ focus() { focused = selector; } }) } });
      driver.render(); return promise;
    },
    async settle() { await new Promise(resolve => setImmediate(resolve)); return driver.render(); },
    unmount() { effects.forEach(effect => effect.cleanup?.()); },
    confirm(value) { confirmation = value; },
    beforeUnload() { let prevented = false; events.get("window:beforeunload")?.({ preventDefault() { prevented = true; }, returnValue: undefined }); return prevented; },
    clickLink() {
      let prevented = false;
      const link = { href: "http://localhost/hr/goals/plans", target: "", hasAttribute: () => false };
      events.get("document:click")?.({ target: new Element(link), button: 0, preventDefault() { prevented = true; }, stopImmediatePropagation() {} });
      return prevented;
    },
    get confirmations() { return confirmations; },
    get focused() { return focused; },
    get updates() { return updates; },
  };
  return driver.render();
}

const load = modules();
const { initialValues, isDateOnly, validatePlan, toInput, isDraftReceipt } = load("create-plan-validation.ts");
const { createPrototypePlanStore } = load("prototype-plans.ts");
const good = { ...initialValues, title: " Delivery ", description: " Purpose ", startDate: "2027-01-01", endDate: "2027-06-30", graceDays: "5" };
const signal = () => new AbortController().signal;
const button = text => node => node.type === "button" && node.props.children === text;
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const props = overrides => ({ adapter: createPrototypePlanStore().createAdapter, canCreate: true, prototype: true, onCancel() {}, onDone() {}, ...overrides });

test("validation trims and allowlists the payload without identity, lifecycle or version fields", () => {
  const input = toInput({ ...good, organizationId: "injected", creatorId: "injected", status: "active", version: 90 });
  assert.deepEqual({ ...input }, { title: "Delivery", description: "Purpose", startDate: "2027-01-01", endDate: "2027-06-30", approvalRequired: true, graceDays: 5 });
  assert.ok(validatePlan({ ...good, title: " " }).title);
  assert.ok(validatePlan({ ...good, title: "x".repeat(121) }).title);
  assert.ok(validatePlan({ ...good, description: "x".repeat(2001) }).description);
  assert.throws(() => toInput(initialValues));
});

test("date/grace boundaries accept equal dates and reject invalid calendars and numeric coercions", () => {
  for (const value of ["0001-01-01", "9999-12-31", "2028-02-29"]) assert.equal(isDateOnly(value), true);
  for (const value of ["0000-01-01", "2027-02-29", "2027-04-31", "2027-1-01", "2027-01-01T00:00:00Z"]) assert.equal(isDateOnly(value), false);
  assert.ok(validatePlan({ ...good, endDate: "2026-12-31" }).endDate);
  assert.deepEqual({ ...validatePlan({ ...good, endDate: good.startDate }) }, {});
  for (const value of ["", "-1", "1.5", "1e2", "Infinity", "366", " 1 "]) assert.ok(validatePlan({ ...good, graceDays: value }).graceDays);
  for (const graceDays of ["0", "365"]) assert.deepEqual({ ...validatePlan({ ...good, graceDays }) }, {});
});

test("shared store creates independent drafts with zero objectives; equal/overlapping dates and duplicate titles are allowed", async () => {
  const store = createPrototypePlanStore();
  const first = await store.createAdapter.create(toInput(good));
  const second = await store.createAdapter.create(toInput({ ...good, endDate: good.startDate }));
  assert.notEqual(first.id, second.id); assert.equal(first.status, "draft"); assert.equal(first.visibleObjectives, 0);
  assert.equal(first.version, 1); assert.equal(first.approvalRequired, true);
  first.title = "Changed";
  assert.equal((await store.plansAdapter.detail(first.id, signal())).title, "Delivery");
  const list = await store.plansAdapter.list({ search: "", status: "all", page: 1, limit: 100 }, signal());
  assert.equal(list.summary.total, 7); assert.equal(list.summary.draft, 3); assert.equal(store.getSnapshot(), 2);
  assert.equal(createPrototypePlanStore().getPlans().length, 5);
});

test("UI 01 and UI 02 observe the same created record and receive one change notification", async () => {
  const local = modules();
  const { prototypePlanStore: store } = local("prototype-plans.ts");
  const { loadDemoOverview } = local("overview.fixture.ts");
  let notices = 0; const unsubscribe = store.subscribe(() => { notices++; });
  const plan = await store.createAdapter.create(toInput(good));
  assert.equal(notices, 1);
  assert.equal((await store.plansAdapter.detail(plan.id, signal())).title, "Delivery");
  const overview = await loadDemoOverview(plan.id, signal());
  assert.equal(overview.plans.length, 6); assert.equal(overview.summary.visibleObjectives, 0);
  assert.equal(overview.summary.myActiveGoals, 0); assert.equal(overview.goals.length, 0);
  unsubscribe(); await store.createAdapter.create(toInput(good)); assert.equal(notices, 1);
});

test("store permission, payload and identity-generation failures are guaranteed pre-write failures", async () => {
  const denied = createPrototypePlanStore([], { canCreate: false });
  assert.equal(denied.getAccess().createPlan, false);
  await assert.rejects(denied.createAdapter.create(toInput(good)), error => error.definiteNoWrite === true);
  const store = createPrototypePlanStore([]);
  for (const patch of [{ status: "active" }, { organizationId: "injected" }, { creatorId: "injected" }, { version: 9 }, { approvalRequired: false }, { graceDays: -1 }, { graceDays: 1.5 }, { endDate: "2026-01-01" }]) {
    await assert.rejects(store.createAdapter.create({ ...toInput(good), ...patch }), error => error.definiteNoWrite === true);
  }
  const unavailable = createPrototypePlanStore([], { createId: () => { throw new Error(); } });
  await assert.rejects(unavailable.createAdapter.create(toInput(good)), error => error.definiteNoWrite === true);
  assert.equal(store.getPlans().length, 0); assert.equal(store.getSnapshot(), 0);
});

test("form denies direct access without capability and renders accessible fixed policies", () => {
  const denied = mount(props({ canCreate: false }));
  assert.match(denied.html(), /You do not have permission/);
  assert.doesNotMatch(denied.html(), /<form/); denied.unmount();
  const app = mount(props());
  assert.match(app.html(), /Browser memory only/); assert.match(app.html(), /Independent Goal approval/);
  assert.match(app.html(), /No Review Cycle is created automatically/);
  assert.doesNotMatch(app.html(), /<input[^>]*name="(status|version|organizationId|creatorId|approvalRequired)"/);
  assert.match(app.html(), /<input[^>]*name="graceDays"[^>]*value="0"/); app.unmount();
});

test("invalid submission makes no adapter call, exposes field errors and focuses the first error", async () => {
  let calls = 0;
  const app = mount(props({ adapter: { create: async () => { calls++; } } }));
  await app.submit(); app.render();
  assert.equal(calls, 0); assert.equal(app.focused, '[name="title"]');
  assert.match(app.html(), /aria-invalid="true"/); assert.match(app.html(), /Correct the highlighted fields/);
  app.fill({ title: "Delivery" });
  assert.equal(app.find(node => node.props.name === "title").props["aria-invalid"], false); app.unmount();
});

test("cancel confirms dirty values, honours rejection and protects links/full-page departures", async () => {
  let cancelled = 0;
  const app = mount(props({ onCancel() { cancelled++; } }));
  assert.equal(app.beforeUnload(), false);
  app.fill({ title: "Unsaved" }); app.confirm(false);
  assert.equal(app.beforeUnload(), true); assert.equal(app.clickLink(), true);
  await app.find(button("Cancel")).props.onClick(); app.render();
  assert.equal(cancelled, 0); assert.equal(app.find(node => node.props.name === "title").props.value, "Unsaved");
  app.confirm(true); await app.find(button("Cancel")).props.onClick(); app.render();
  assert.equal(cancelled, 1); assert.equal(app.beforeUnload(), false); app.unmount();
  assert.equal(app.beforeUnload(), false);
});

test("clean cancel does not prompt, and cancelled navigation failures preserve the form", async () => {
  const app = mount(props({ onCancel() { throw new Error("private"); } }));
  await app.find(button("Cancel")).props.onClick(); app.render();
  assert.equal(app.confirmations, 0); assert.match(app.html(), /Unable to open Goal Plans/);
  assert.doesNotMatch(app.html(), /private/); app.unmount();
});

test("single-flight submission ignores duplicate clicks and validates the successful receipt", async () => {
  const pending = deferred(); let calls = 0;
  const store = createPrototypePlanStore();
  const app = mount(props({ adapter: { create(input) { calls++; return pending.promise.then(() => store.createAdapter.create(input)); } } }));
  app.fill(good); const first = app.submit(); const second = app.submit();
  assert.equal(calls, 1); assert.equal(app.find(node => node.type === "fieldset").props.disabled, true);
  assert.match(app.html(), /Saving…/); pending.resolve(); await Promise.all([first, second]); app.render();
  assert.match(app.html(), /Goal Plan created/); assert.match(app.html(), /Delivery has been saved as a draft in prototype state/);
  assert.equal(app.beforeUnload(), false); assert.doesNotMatch(app.html(), /<form/); app.unmount();
});

test("definite pre-write errors preserve editable values and allow an explicit later attempt", async () => {
  let calls = 0;
  const app = mount(props({ adapter: { async create(input) {
    calls++;
    if (calls === 1) throw new (app.load("create-plan.types.ts").CreatePlanError)("Fix the plan fields.", true);
    return createPrototypePlanStore().createAdapter.create(input);
  } } }));
  app.fill(good); await app.submit(); app.render();
  assert.match(app.html(), /Fix the plan fields/); assert.equal(app.find(node => node.type === "fieldset").props.disabled, false);
  assert.equal(app.find(node => node.props.name === "title").props.value, good.title);
  await app.submit(); app.render(); assert.equal(calls, 2); assert.match(app.html(), /Goal Plan created/); app.unmount();
});

test("unknown failures and malformed receipts block every resubmission and only offer checking the list", async () => {
  for (const malformed of [false, true]) {
    let calls = 0, checked = 0;
    const app = mount(props({ onCheckPlans() { checked++; }, adapter: { async create() {
      calls++; if (!malformed) throw new Error("Private network/500 details");
      return { id: "bad", status: "active" };
    } } }));
    app.fill(good); await app.submit(); app.render();
    assert.match(app.html(), /Creation could not be confirmed/); assert.doesNotMatch(app.html(), /Private network/);
    assert.equal(app.find(node => node.type === "fieldset").props.disabled, true);
    await app.submit(); app.render(); assert.equal(calls, 1);
    await app.find(button("Check Goal Plans")).props.onClick(); app.render(); assert.equal(checked, 1); app.unmount();
  }
});

test("post-write notification failure is ambiguous and leaves exactly one record to discover", async () => {
  const store = createPrototypePlanStore([]);
  store.subscribe(() => { throw new Error("Post-write refresh failure"); });
  const app = mount(props({ adapter: store.createAdapter })); app.fill(good);
  await app.submit(); app.render(); assert.match(app.html(), /Creation could not be confirmed/);
  await app.submit(); assert.equal(store.getPlans().length, 1); assert.equal(store.getSnapshot(), 1); app.unmount();
});

test("saved receipt survives refresh/navigation failure; retry never calls create again", async () => {
  const store = createPrototypePlanStore(); let writes = 0, navigation = 0;
  const app = mount(props({ adapter: { async create(input) { writes++; return store.createAdapter.create(input); } }, onDone() {
    navigation++; if (navigation === 1) throw new Error("Read/navigation failed");
  } }));
  app.fill(good); await app.submit(); app.render();
  await app.find(button("Back to Goal Plans")).props.onClick(); app.render();
  assert.match(app.html(), /Plan was saved. Refresh or navigation failed/); assert.match(app.html(), /Goal Plan created/);
  await app.find(button("Back to Goal Plans")).props.onClick(); app.render();
  assert.equal(writes, 1); assert.equal(navigation, 2); assert.equal(store.getPlans().length, 6); app.unmount();
});

test("duplicate success navigation is locked while opening, and unmounted submissions do not set state", async () => {
  const store = createPrototypePlanStore(); const navigation = deferred(); let calls = 0;
  const app = mount(props({ adapter: store.createAdapter, onDone() { calls++; return navigation.promise; } }));
  app.fill(good); await app.submit(); app.render();
  const first = app.find(button("Back to Goal Plans")).props.onClick(); app.render();
  await app.find(button("Opening…")).props.onClick(); assert.equal(calls, 1);
  navigation.resolve(); await first; app.render(); app.unmount();
  const pending = deferred();
  const other = mount(props({ adapter: { create: () => pending.promise } })); other.fill(good);
  const write = other.submit(); other.unmount(); const updates = other.updates;
  pending.resolve(await store.createAdapter.create(toInput(good))); await write;
  assert.equal(other.updates, updates);
});

test("receipt validation rejects records that do not confirm the requested draft", async () => {
  const input = toInput(good); const plan = await createPrototypePlanStore().createAdapter.create(input);
  assert.equal(isDraftReceipt(plan, input), true);
  for (const patch of [{ id: "" }, { title: "Other" }, { status: "active" }, { visibleObjectives: 1 }, { approvalRequired: false }, { graceDays: 99 }, { version: undefined }]) {
    assert.equal(isDraftReceipt({ ...plan, ...patch }, input), false);
  }
});

test("changing the prototype session clears drafts and rejects an old-session read", async () => {
  const store = createPrototypePlanStore();
  store.setContext("actor-a");
  const created = await store.createAdapter.create(toInput(good));
  const pending = store.plansAdapter.list({ search: "", status: "all", page: 1, limit: 100 }, signal());
  store.setContext("actor-b");
  await assert.rejects(pending, /session changed/);
  assert.equal(store.getPlans().length, 5);
  await assert.rejects(store.plansAdapter.detail(created.id, signal()));
  store.setContext(null);
  assert.equal(store.getPlans().length, 0);
  await assert.rejects(store.createAdapter.create(toInput(good)), error => error.definiteNoWrite === true);
});
