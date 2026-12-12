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
      exports, structuredClone, AbortController, URL, crypto: { randomUUID }, ...overrides,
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
function mount(filename, props, exported = "default") {
  const state = [], refs = [], effects = [], events = new Map();
  let si = 0, ri = 0, ei = 0, pending = [], tree, updates = 0, confirm = true, confirmations = 0, restored = 0;
  class Element { closest() { return { href: "http://localhost/elsewhere", target: "", hasAttribute: () => false }; } }
  const hooks = {
    useId: () => "details-test",
    useState(initial) { const i = si++; if (!(i in state)) state[i] = typeof initial === "function" ? initial() : initial; return [state[i], next => { updates++; state[i] = typeof next === "function" ? next(state[i]) : next; }]; },
    useRef(initial) { const i = ri++; if (!(i in refs)) refs[i] = { current: initial }; return refs[i]; },
    useEffect(callback, deps) { const i = ei++; if (!effects[i] || deps.some((value, j) => value !== effects[i].deps[j])) pending.push(() => { effects[i]?.cleanup?.(); effects[i] = { deps, cleanup: callback() }; }); },
  };
  const load = modules({ react: hooks, Element,
    window: { location: { href: "http://localhost/details" }, history: { state: {}, pushState() { restored++; }, back() {} }, confirm() { confirmations++; return confirm; }, addEventListener: (name, cb) => events.set(name, cb), removeEventListener: name => events.delete(name) },
    document: { addEventListener: (name, cb) => events.set(name, cb), removeEventListener: name => events.delete(name) },
  });
  const Component = load(filename)[exported];
  const app = {
    render(next = {}) { props = { ...props, ...next }; si = ri = ei = 0; tree = Component(props); const callbacks = pending; pending = []; callbacks.forEach(cb => cb()); return app; },
    async settle() { await new Promise(resolve => setImmediate(resolve)); return app.render(); },
    find(predicate) {
      function walk(node) { if (!React.isValidElement(node)) return; if (predicate(node)) return node; for (const child of React.Children.toArray(node.props.children)) { const found = walk(child); if (found) return found; } }
      const found = walk(tree); assert.ok(found, "Expected element was not found"); return found;
    },
    fill(name, value) { app.find(node => node.props.name === name).props.onChange({ target: { value, checked: value } }); return app.render(); },
    html: () => renderToStaticMarkup(tree),
    submit() { const promise = app.find(node => node.type === "form").props.onSubmit({ preventDefault() {}, currentTarget: { querySelector: () => ({ focus() {} }) } }); app.render(); return promise; },
    button(text) { return app.find(node => node.type === "button" && node.props.children === text); },
    unmount() { effects.forEach(effect => effect.cleanup?.()); },
    confirm(value) { confirm = value; },
    event(name) { let prevented = false; events.get(name)?.({ button: 0, target: new Element(), preventDefault() { prevented = true; }, stopImmediatePropagation() { prevented = true; } }); return prevented; },
    get tree() { return tree; }, get updates() { return updates; }, get confirmations() { return confirmations; }, get restored() { return restored; },
  };
  return app.render();
}
const load = modules();
const { createPrototypePlanStore } = load("prototype-plans.ts");
const { parseDefinition, editable, measurementPreview, displayProgress, isWriteReceipt } = load("key-result-validation.ts");
const signal = () => new AbortController().signal;
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const input = { title: "API delivery", type: "increase", baseline: 0, target: 10, unit: "APIs", evidenceRequired: false };
const fields = patch => ({ ...input, baseline: "0", target: "10", ...patch });
const kr = patch => ({ ...input, id: "kr", reportedActual: null, verifiedActual: null, reportedProgress: 0, verifiedProgress: null, hasCheckIns: false, canEdit: true, ...patch });
const goal = patch => ({ id: "draft", title: "Reliable authentication", description: "An accountable outcome", planId: "demo-plan", planTitle: "Banking Application Delivery", planStatus: "active",
  ownerId: "emp_a", ownerName: "Employee A", scope: "individual", status: "draft", approval: "not_submitted", aggregationMode: "own_key_results", version: 1,
  parent: null, alignment: "standalone", standaloneReason: "An independent priority", canViewDetails: true, reportedProgress: 0, verifiedProgress: null,
  keyResults: [kr()], access: { addKR: true }, ...patch });
function storeFor(patch = {}) {
  return createPrototypePlanStore(undefined, { objectives: [{ ...goal(patch), parentId: null, definitionAccess: true }] });
}
const formProps = patch => ({ goal: goal(), adapter: storeFor().detailAdapterForContext(), onSaved() {}, onCancel() {}, isCurrent: () => true, ...patch });
const detailProps = patch => ({ goalId: "draft", identityKey: "hr:a", adapter: storeFor().detailAdapterForContext(), onBack() {}, isCurrent: () => true, ...patch });

test("UI 09 refreshes current detail on shared revision and renders a reusable approval action slot", async () => {
  let reads = 0; const original = storeFor().detailAdapterForContext();
  const app = mount("goal-details.tsx", detailProps({ adapter: { ...original, async get(...args) { reads++; return original.get(...args); } }, approvalActions: g => React.createElement("button", { "data-approval-goal": g.id }, "Approval actions") }), "Workspace");
  await app.settle(); assert.match(app.html(), /data-approval-goal="draft"/); assert.equal(reads, 1);
  app.render({ refreshKey: 2 }); assert.match(app.html(), /Loading Goal/); await app.settle(); assert.equal(reads, 2); app.unmount();
});

test("UI 10 exposes the same check-in action slot for the Goal and each authorized KR", async () => {
  const app = mount("goal-details.tsx", detailProps({ checkInActions: (goalId, krId) => React.createElement("button", { "data-check-in": `${goalId}:${krId ?? "all"}` }, "Check-in entry") }), "Workspace");
  await app.settle(); assert.match(app.html(), /data-check-in="draft:all"/); assert.match(app.html(), /data-check-in="draft:kr"/); app.unmount();
});

test("UI 09 background definition changes freeze an existing editor without replacing its inputs or expected version", async () => {
  let value = goal(); const app = mount("goal-details.tsx", detailProps({ adapter: { async get() { return value; } } }), "Workspace");
  await app.settle(); app.button("Edit").props.onClick(); app.render();
  const form = () => app.find(n => !!n.props.onSaved);
  assert.equal(form().props.goal.version, 1); assert.equal(form().props.kr.canEdit, true); const originalKey = form().key;
  value = goal({ version: 2 }); app.render({ refreshKey: 1 }); assert.equal(form().props.kr.canEdit, false);
  await app.settle(); assert.equal(form().props.kr.canEdit, false); assert.equal(form().key, originalKey); app.unmount();
});
function validForm(patch = {}) { return mount("key-result-form.tsx", formProps(patch)).fill("title", input.title).fill("target", "10").fill("unit", "APIs"); }

test("all measurement types, trimmed text, decimal/exponent values and exact numeric limits", () => {
  assert.equal(parseDefinition(fields({ title: " API delivery ", target: "1.25e2" })).title, "API delivery");
  assert.equal(parseDefinition(fields({ type: "decrease", baseline: "20", target: "5" })).target, 5);
  assert.equal(parseDefinition(fields({ type: "milestone", target: "1", unit: "completion" })).target, 1);
  assert.equal(parseDefinition(fields({ baseline: "-1e12", target: "1e12", title: "x".repeat(160), unit: "x".repeat(40) })).target, 1e12);
});
test("invalid measurements, boundaries, direction, milestone unit and boolean policy are rejected", () => {
  for (const patch of [{ baseline: "" }, { target: "0x10" }, { target: "Infinity" }, { target: "NaN" }, { target: "1e13" }, { baseline: "-1e13" }, { target: "0" },
    { type: "decrease" }, { type: "unknown" }, { type: "milestone", target: "2", unit: "completion" }, { type: "milestone", target: "1", unit: "items" },
    { title: " " }, { title: "x".repeat(161) }, { unit: " " }, { unit: "x".repeat(41) }, { evidenceRequired: "false" }]) assert.throws(() => parseDefinition(fields(patch)), JSON.stringify(patch));
});
test("illustrative progress clamps only percentages and preserves unavailable versus zero", () => {
  assert.equal(measurementPreview(input, 12), 100); assert.equal(measurementPreview(input, -2), 0);
  assert.equal(measurementPreview({ ...input, type: "decrease", baseline: 20, target: 5 }, 11), 60);
  assert.equal(measurementPreview({ ...input, type: "milestone", target: 1 }, .5), null);
  for (const value of [null, NaN, Infinity, -1, 101]) assert.equal(displayProgress(value), "Unavailable");
  assert.equal(displayProgress(0), "0%");
});
test("all lifecycle, Plan, approval, aggregation, version and capability restrictions fail closed", () => {
  assert.equal(editable(goal()), true);
  for (const patch of [{ status: "active" }, { status: "completed" }, { status: "cancelled" }, { planStatus: "closed" }, { planStatus: "archived" }, { planStatus: null },
    { approval: "pending" }, { approval: "approved" }, { approval: null }, { aggregationMode: "children_only" }, { aggregationMode: null }, { version: null }, { version: 0 },
    { version: 1.5 }, { version: Number.MAX_SAFE_INTEGER }, { access: { addKR: false } }, { access: { addKR: "true" } }, { canViewDetails: false }]) assert.equal(editable(goal(patch)), false, JSON.stringify(patch));
  for (const approval of ["not_submitted", "changes_requested", "rejected"]) assert.equal(editable(goal({ approval })), true);
});
test("any historical or unknown KR history locks all definition writes", () => {
  for (const hasCheckIns of [true, null, undefined]) {
    const g = goal({ keyResults: [kr(), kr({ id: "historical", hasCheckIns })] });
    assert.equal(editable(g), false); assert.equal(editable(g, g.keyResults[0]), false);
  }
  assert.equal(editable(goal(), kr({ canEdit: false })), false);
});
test("shared UI 05 draft opens empty and add/edit increment business version without creating achievements", async () => {
  const store = createPrototypePlanStore();
  const created = await store.objectiveCreateAdapter.create({ mode: "assign", title: "New draft", description: "", planId: "demo-plan", scope: "individual", ownerId: "emp_a", parentId: "team" });
  const adapter = store.detailAdapterForContext(), initial = await adapter.get(created.id, signal());
  assert.equal(initial.keyResults.length, 0); assert.equal(initial.version, 1); assert.equal(initial.parent.id, "team");
  const beforeRevision = store.getSnapshot();
  const added = await adapter.add(created.id, { ...input, expectedVersion: 1 });
  assert.equal(added.version, 2); assert.equal(added.keyResults[0].reportedActual, null); assert.equal(added.keyResults[0].verifiedActual, null); assert.equal(added.keyResults[0].verifiedProgress, null);
  const edited = await adapter.edit(created.id, added.keyResults[0].id, { ...input, type: "decrease", baseline: 20, target: 5, expectedVersion: 2 });
  assert.equal(edited.version, 3); assert.equal(edited.keyResults[0].baseline, 20); assert.equal(store.getSnapshot(), beforeRevision + 2);
  assert.equal(store.getObjectives().find(row => row.id === created.id).version, 3);
  assert.equal((await store.objectivesAdapter.list({ search: "New draft", planId: "all", scope: "all", status: "all", approval: "all", page: 1, limit: 5 }, signal())).objectives[0].version, 3);
  assert.equal(store.getPlans().find(plan => plan.id === "demo-plan").visibleObjectives, 7);
});
test("writes reject extra fields and non-number measurements without data/version changes", async () => {
  const store = storeFor(), adapter = store.detailAdapterForContext();
  for (const patch of [{ reportedActual: 5 }, { reportedProgress: 50 }, { ownerId: "other" }, { baseline: "0" }, { evidenceRequired: 1 }, { expectedVersion: 0 }, { expectedVersion: 1.5 }, { title: "" }]) {
    await assert.rejects(adapter.add("draft", { ...input, expectedVersion: 1, ...patch }), cause => cause.confirmedNoWrite === true);
  }
  assert.equal((await adapter.get("draft", signal())).version, 1); assert.equal(store.getSnapshot(), 0);
});
test("concurrent stale definitions cannot both commit and returned objects cannot mutate the store", async () => {
  const adapter = storeFor().detailAdapterForContext();
  const results = await Promise.allSettled([adapter.add("draft", { ...input, expectedVersion: 1 }), adapter.edit("draft", "kr", { ...input, expectedVersion: 1 })]);
  assert.equal(results.filter(item => item.status === "fulfilled").length, 1);
  const rejected = results.find(item => item.status === "rejected"); assert.equal(rejected.reason.code, "STALE_VERSION");
  const view = await adapter.get("draft", signal()); view.keyResults[0].target = 999;
  assert.equal((await adapter.get("draft", signal())).keyResults[0].target, 10);
});
test("adapter independently locks invalid legacy definitions and historical/unknown records", async () => {
  for (const patch of [{ status: "active" }, { approval: "pending" }, { version: null }, { definitionAccess: false }, { keyResults: [kr({ hasCheckIns: true })] }, { keyResults: [kr({ hasCheckIns: null })] }, { keyResults: [kr({ unit: "" })] }]) {
    const adapter = createPrototypePlanStore(undefined, { objectives: [{ ...goal(), parentId: null, definitionAccess: true, ...patch }] }).detailAdapterForContext();
    await assert.rejects(adapter.add("draft", { ...input, expectedVersion: 1 }), cause => cause.confirmedNoWrite === true);
    await assert.rejects(adapter.edit("draft", "kr", { ...input, expectedVersion: 1 }), cause => cause.confirmedNoWrite === true);
  }
});
test("hidden parent identifiers and titles never appear in authorized detail responses", async () => {
  const store = createPrototypePlanStore(undefined, { objectives: [{ ...goal(), parentId: "secret", definitionAccess: true }, { ...goal(), id: "secret", title: "Classified parent", canViewDetails: false }] });
  const result = await store.detailAdapterForContext().get("draft", signal());
  assert.equal(result.alignment, "unavailable"); assert.equal(result.parent, null); assert.doesNotMatch(JSON.stringify(result), /secret|Classified/);
});
test("identity-bound adapters reject old reads/writes and employee details cannot expose other owners", async () => {
  const store = storeFor(); store.setContext("hr:a", { id: "a", role: "hr" });
  const adapter = store.detailAdapterForContext("hr:a"), pending = adapter.get("draft", signal());
  store.setContext("hr:b", { id: "b", role: "hr" });
  await assert.rejects(pending); await assert.rejects(adapter.add("draft", { ...input, expectedVersion: 1 }));
  assert.equal(store.getObjectives()[0].version, 1);
  store.setContext("employee:a", { id: "a", role: "employee" });
  await assert.rejects(store.detailAdapterForContext().get("draft", signal()), cause => cause.code === "GOAL_UNAVAILABLE");
  const proposal = await store.objectiveCreateAdapter.create({ mode: "propose", title: "My draft", description: "", planId: "demo-plan", scope: "individual", standaloneReason: "An independent priority" });
  const own = await store.detailAdapterForContext().get(proposal.id, signal()); assert.equal(own.ownerId, "prototype-self"); assert.equal(own.access.addKR, true);
  store.setContext(null); await assert.rejects(store.detailAdapterForContext().get(proposal.id, signal()));
});
test("aborted and missing detail reads fail without substituting sample data", async () => {
  const adapter = storeFor().detailAdapterForContext(), c = new AbortController(); c.abort();
  await assert.rejects(adapter.get("draft", c.signal)); await assert.rejects(adapter.get("missing", signal()), cause => cause.code === "GOAL_UNAVAILABLE");
});
test("subscriber failures after commit still return the successful receipt", async () => {
  const store = storeFor(); store.subscribe(() => { throw Error("refresh failed"); });
  const saved = await store.detailAdapterForContext().add("draft", { ...input, expectedVersion: 1 });
  assert.equal(saved.version, 2); assert.equal(store.getObjectives()[0].version, 2);
});
test("form defaults evidence false and milestone fixes all measurement fields", () => {
  const app = mount("key-result-form.tsx", formProps());
  assert.equal(app.find(node => node.props.name === "evidenceRequired").props.checked, false);
  app.fill("type", "milestone");
  for (const [name, value] of [["baseline", "0"], ["target", "1"], ["unit", "completion"]]) { const field = app.find(node => node.props.name === name); assert.equal(field.props.value, value); assert.equal(field.props.readOnly, true); }
  assert.match(app.html(), /not a recorded achievement/); app.unmount();
});
test("invalid and locked forms never call the adapter", async () => {
  let writes = 0; const adapter = { add() { writes++; } };
  const app = mount("key-result-form.tsx", formProps({ adapter })); await app.submit(); app.render(); assert.match(app.html(), /Title must contain/); assert.equal(writes, 0); app.unmount();
  const locked = validForm({ adapter, goal: goal({ status: "active" }) }); await locked.submit(); assert.equal(writes, 0); assert.equal(locked.find(node => node.type === "fieldset").props.disabled, true); locked.unmount();
});
test("duplicate submissions are single flight and payloads contain only definition plus expectedVersion", async () => {
  const pending = deferred(); let writes = 0, sent, saved = 0;
  const adapter = storeFor().detailAdapterForContext();
  const app = validForm({ adapter: { add(id, value) { writes++; sent = value; return pending.promise.then(() => adapter.add(id, value)); } }, onSaved() { saved++; } });
  const a = app.submit(), b = app.submit(); assert.equal(writes, 1); assert.equal(sent.expectedVersion, 1);
  assert.deepEqual(Object.keys(sent).sort(), ["title", "type", "baseline", "target", "unit", "evidenceRequired", "expectedVersion"].sort());
  pending.resolve(); await Promise.all([a, b]); assert.equal(saved, 1); app.unmount();
});
test("confirmed validation rejection preserves fields and permits an explicit corrected attempt", async () => {
  let writes = 0, saved = 0; const adapter = storeFor().detailAdapterForContext();
  const app = validForm({ adapter: { add(id, value) { if (++writes === 1) return Promise.reject({ confirmedNoWrite: true, message: "Check the definition" }); return adapter.add(id, value); } }, onSaved() { saved++; } });
  await app.submit(); app.render(); assert.equal(app.find(node => node.props.name === "title").props.value, input.title); assert.match(app.html(), /Check the definition/);
  assert.equal(writes, 1); await app.submit(); assert.equal(writes, 2); assert.equal(saved, 1); app.unmount();
});
test("uncertain failures and malformed receipts block resubmission until explicit reload", async () => {
  for (const malformed of [false, true]) {
    let writes = 0, reloads = 0;
    const app = validForm({ adapter: { async add() { writes++; if (malformed) return {}; throw Error("network details"); } }, onCancel() { reloads++; } });
    await app.submit(); app.render(); assert.match(app.html(), /outcome is uncertain/); assert.doesNotMatch(app.html(), /network details/);
    await app.submit(); assert.equal(writes, 1); await app.button("Reload Goal").props.onClick(); assert.equal(reloads, 1); app.unmount();
  }
});
test("stale versions preserve the draft and require reload rather than an automatic write", async () => {
  let writes = 0;
  const app = validForm({ adapter: { async add() { writes++; throw { confirmedNoWrite: true, code: "STALE_VERSION", message: "This Goal changed" }; } } });
  await app.submit(); app.render(); assert.match(app.html(), /This Goal changed/); assert.equal(app.find(node => node.props.name === "title").props.value, input.title);
  await app.submit(); assert.equal(writes, 1); app.unmount();
});
test("discard protection covers cancel, sidebar, browser history and page unload", async () => {
  let cancels = 0; const app = validForm({ onCancel() { cancels++; } }); await app.settle(); app.confirm(false);
  assert.equal(app.event("beforeunload"), true); assert.equal(app.event("click"), true); assert.equal(app.event("popstate"), true); assert.equal(app.restored, 2);
  app.button("Cancel").props.onClick(); assert.equal(cancels, 0); assert.equal(app.find(node => node.props.name === "title").props.value, input.title);
  app.confirm(true); app.button("Cancel").props.onClick(); assert.equal(cancels, 1); app.unmount();
});
test("late mutations cannot call saved callbacks or update unmounted/different identity forms", async () => {
  for (const unmount of [true, false]) {
    const pending = deferred(); let saved = 0, current = true;
    const app = validForm({ adapter: { add: () => pending.promise }, isCurrent: () => current, onSaved() { saved++; } });
    const saving = app.submit(); if (unmount) app.unmount(); else current = false;
    const count = app.updates; pending.resolve(goal({ version: 2, keyResults: [kr(), kr({ id: "new" })] })); await saving;
    assert.equal(saved, 0); assert.equal(app.updates, count); if (!unmount) app.unmount();
  }
});
test("write receipts reject mismatched Goal, version, ownership and measurement", () => {
  const before = goal(), write = { ...input, expectedVersion: 1 }, next = goal({ version: 2, keyResults: [kr(), kr({ id: "new" })] });
  assert.equal(isWriteReceipt(next, before, write), true);
  for (const patch of [{ id: "other" }, { version: 1 }, { ownerId: "other" }, { approval: "pending" }, { keyResults: [kr(), kr({ id: "new", target: 20 })] }]) assert.equal(isWriteReceipt({ ...next, ...patch }, before, write), false);
});
test("details render dual progress, metadata, standalone justification and empty state", async () => {
  const app = mount("goal-details.tsx", detailProps({ adapter: { async get() { return goal({ keyResults: [] }); } } }), "Workspace");
  assert.match(app.html(), /Loading Goal/); await app.settle(); const html = app.html();
  for (const expected of [/Banking Application Delivery/, /Employee A/, /Business version/, /Approval: Not submitted/, /An independent priority/, /No Key Results available/, /Unavailable/, /Reported progress/]) assert.match(html, expected);
  assert.equal((html.match(/role="progressbar"/g) ?? []).length, 1); app.unmount();
});
test("active details show authoritative actuals and lock add/edit without changing progress", async () => {
  const app = mount("goal-details.tsx", detailProps({ goalId: "individual", adapter: createPrototypePlanStore().detailAdapterForContext() }), "Workspace");
  await app.settle(); const html = app.html(); assert.match(html, /40%/); assert.match(html, /30%/); assert.match(html, /Actual: 8/); assert.match(html, /Measurement locked after check-in/);
  assert.equal(app.button("+ Add Key Result").props.disabled, true); app.unmount();
});
test("detail errors distinguish unavailable, unauthorized and generic failures without fallback", async () => {
  for (const [code, expected] of [["UNAUTHENTICATED", /Sign in/], ["FORBIDDEN", /do not have access/], ["GOAL_UNAVAILABLE", /missing or inaccessible/], ["SERVER", /Unable to retrieve/]]) {
    const app = mount("goal-details.tsx", detailProps({ adapter: { async get() { throw { code }; } } }), "Workspace"); await app.settle();
    assert.match(app.html(), expected); assert.doesNotMatch(app.html(), /Reliable authentication/); app.unmount();
  }
});
test("obsolete detail success/failure cannot replace current requests even when abort is ignored", async () => {
  for (const fails of [false, true]) {
    const old = deferred(); const app = mount("goal-details.tsx", detailProps({ adapter: { get: () => old.promise } }), "Workspace"); await app.settle();
    app.render({ adapter: { async get() { return goal({ title: "Current Goal" }); } } }); await app.settle();
    if (fails) old.reject(Error("obsolete")); else old.resolve(goal({ title: "Old Goal" })); await app.settle();
    assert.match(app.html(), /Current Goal/); assert.doesNotMatch(app.html(), /Old Goal|Unable to retrieve/); app.unmount();
  }
});
test("successful save remains distinct from subsequent refresh failure and retry performs reads only", async () => {
  let reads = 0; const app = mount("goal-details.tsx", detailProps({ adapter: { async get() { if (++reads === 2) throw Error("refresh failed"); return goal(); } } }), "Workspace");
  await app.settle(); app.button("+ Add Key Result").props.onClick(); app.render();
  app.find(node => !!node.props.onSaved).props.onSaved(goal({ version: 2 })); app.render(); await app.settle();
  assert.match(app.html(), /Key Result saved/); app.button("Reload Goal").props.onClick(); app.render(); await app.settle();
  assert.match(app.html(), /Key Result saved/); assert.match(app.html(), /Your save remains recorded/); assert.match(app.html(), /Unable to retrieve/);
  app.button("Retry loading Goal").props.onClick(); app.render(); await app.settle(); assert.equal(reads, 3); app.unmount();
});
test("Goal Details component keys isolate both Goal and authenticated identity", () => {
  const Component = load("goal-details.tsx").default;
  assert.notEqual(Component(detailProps()).key, Component(detailProps({ goalId: "other" })).key);
  assert.notEqual(Component(detailProps()).key, Component(detailProps({ identityKey: "hr:b" })).key);
});
test("editing prefills the same form and uses the original KR identifier and current expectedVersion", async () => {
  const store = storeFor(); let sent, saved;
  const adapter = store.detailAdapterForContext();
  const app = mount("key-result-form.tsx", formProps({ kr: kr(), adapter: { edit(id, krId, value) { sent = [id, krId, value]; return adapter.edit(id, krId, value); } }, onSaved(value) { saved = value; } }));
  assert.equal(app.find(node => node.props.name === "target").props.value, "10");
  app.fill("target", "20"); await app.submit(); assert.equal(sent[1], "kr"); assert.equal(sent[2].expectedVersion, 1); assert.equal(saved.keyResults.length, 1); assert.equal(saved.keyResults[0].target, 20); app.unmount();
});
test("closed and archived Plans independently reject detail mutations", async () => {
  for (const status of ["closed", "archived"]) {
    const plans = createPrototypePlanStore().getPlans().map(plan => ({ ...plan, status }));
    const adapter = createPrototypePlanStore(plans, { objectives: [{ ...goal(), parentId: null, definitionAccess: true }] }).detailAdapterForContext();
    assert.equal((await adapter.get("draft", signal())).access.addKR, false);
    await assert.rejects(adapter.add("draft", { ...input, expectedVersion: 1 }), cause => cause.code === "MEASUREMENT_LOCKED");
  }
});
test("post-save view refresh failure retains success, and late detail callbacks are ignored", async () => {
  let current = true, changed = 0;
  const app = mount("goal-details.tsx", detailProps({ isCurrent: () => current, onChanged() { changed++; throw Error("refresh failed"); } }), "Workspace");
  await app.settle(); app.button("+ Add Key Result").props.onClick(); app.render();
  const callback = app.find(node => !!node.props.onSaved).props.onSaved;
  callback(goal({ version: 2 })); app.render(); await app.settle();
  assert.equal(changed, 1); assert.match(app.html(), /Key Result saved. Other views could not refresh/);
  current = false; const count = app.updates; callback(goal({ title: "Obsolete" })); await app.settle(); assert.equal(app.updates, count); app.unmount();
});
