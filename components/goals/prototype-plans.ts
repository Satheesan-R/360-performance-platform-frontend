import type { PlanDetail, PlansAdapter } from "./plans.types";
import { filterPlans } from "./plans-utils";
import { CreatePlanError, type CreatePlanAdapter } from "./create-plan.types";
import { toInput, validatePlan } from "./create-plan-validation";
import type { ObjectivesAdapter } from "./objectives.types";
import { localList } from "./objectives-utils";
import { getPrototypeObjectiveSeed } from "./prototype-objectives";
import { creationOptions, prototypeSelf, type PrototypeActor, type PrototypeObjective } from "./prototype-goal-eligibility";
import { CreateObjectiveError, type Adapter, type CreatedObjective, type FormFields } from "./create-objective.types";
import { validate as validateObjective } from "./create-objective-validation";
import { DetailError, type DetailAdapter, type GoalDetail, type KRWrite } from "./key-results.types";
import { editable, parseDefinition, validDefinition } from "./key-result-validation";
import { AlignmentError, type AlignmentAdapter, type AlignmentGoal } from "./alignment.types";
import { buildTree, MAX_GOALS, rank } from "./alignment-tree";
import { MyGoalsError, type MyGoalsAdapter, type PersonalGoal } from "./my-goals.types";
import { filterOwned, MAX_PERSONAL_GOALS, summarize, validateQuery, verifyPage } from "./my-goals-utils";
import { ApprovalError, type ApprovalAdapter } from "./approvals.types";
import { approvalWorkspace, mutateApproval, type ApprovalPolicy, type ApprovalState } from "./prototype-approvals";
import { CheckInError, type CheckInAdapter } from "./check-ins.types";
import { appendCheckIn, canReadDelegatedDetails, checkInWorkspace, type CheckInPolicy, type CheckInState } from "./prototype-check-ins";
import { decideVerification, verificationWorkspace, type VerificationPolicy } from "./prototype-verification";
import { VerificationError, type VerificationAdapter } from "./verification.types";
import { aggregationView, saveAggregation, type AggregationPolicy, type AggregationAudit } from "./prototype-aggregation";
import { completionWorkspace, mutateCompletion, type CompletionPolicy, type CompletionState } from "./prototype-completion";
import { CompletionError, type Adapter as CompletionAdapter } from "./completion.types";
import { AggregationError, type Adapter as AggregationAdapter } from "./aggregation.types";
import { appendHistory, historyOptions, historyPage, type HistoryPolicy, type HistoryState, type EventInput } from "./prototype-history";
import { HistoryError, type HistoryAdapter } from "./history.types";
import { reportFor, type ReportPolicy } from "./prototype-reports";
import { ReportError, type ReportAdapter } from "./reports.types";
import { csvFor } from "./reports-utils";

// Seed data for the shared UI 01–06 browser-memory prototype, never an API fallback.
// Objective counts are projected from shared records rather than these seed values.
// Banking keeps UI 01's stable ID; the supplied UI 02 fixture names it demo-1.
const catalogue: readonly PlanDetail[] = Object.freeze([
  { id: "demo-plan", title: "Banking Application Delivery", description: "Deliver a secure, reliable banking application across engineering teams.", startDate: "2027-01-01", endDate: "2027-06-30", status: "active", visibleObjectives: 6, canViewDetails: true, approvalRequired: true, graceDays: 5, version: 2 },
  { id: "demo-2", title: "Employee Development 2027", description: "Build professional skills and individual development objectives.", startDate: "2027-01-01", endDate: "2027-12-31", status: "draft", visibleObjectives: 0, canViewDetails: true, approvalRequired: true, graceDays: 0, version: 1 },
  { id: "demo-3", title: "Operational Excellence 2026", description: "Improve internal processes and service reliability.", startDate: "2026-01-01", endDate: "2026-06-30", status: "closed", visibleObjectives: 4, canViewDetails: true, approvalRequired: true, graceDays: 0, version: 3 },
  { id: "demo-4", title: "Digital Transformation", description: "Modernize internal systems and cross-team collaboration.", startDate: "2027-02-01", endDate: "2027-08-31", status: "active", visibleObjectives: 3, canViewDetails: true, approvalRequired: true, graceDays: 3, version: 2 },
  { id: "demo-5", title: "Service Improvement 2025", description: "Historical customer support improvement plan.", startDate: "2025-01-01", endDate: "2025-12-31", status: "archived", visibleObjectives: 2, canViewDetails: true, approvalRequired: true, graceDays: 0, version: 4 },
].map(plan => Object.freeze(plan as PlanDetail)));

// Factory isolates tests; the app uses the single instance below for every screen.
export function createPrototypePlanStore(seed: readonly PlanDetail[] = catalogue, options: { canCreate?: boolean; createId?: () => string; objectives?: readonly PrototypeObjective[]; createGoal?: boolean; proposeGoal?: boolean; approvalPolicy?: ApprovalPolicy; approvalState?: ApprovalState; checkInPolicy?: CheckInPolicy; checkInState?: CheckInState; verificationPolicy?: VerificationPolicy; aggregationPolicy?: AggregationPolicy; aggregationAudits?: readonly AggregationAudit[]; completionPolicy?: CompletionPolicy; completionState?: CompletionState; historyPolicy?: HistoryPolicy; historyState?: HistoryState; reportPolicy?: ReportPolicy; businessNow?: () => Date } = {}) {
  const initialPlans = structuredClone(seed) as PlanDetail[];
  let plans: PlanDetail[] = structuredClone(initialPlans);
  const initialObjectives = structuredClone(options.objectives ?? getPrototypeObjectiveSeed()).filter(row => initialPlans.some(plan => plan.id === row.planId));
  let objectives: PrototypeObjective[] = structuredClone(initialObjectives);
  const initialApprovals = structuredClone(options.approvalState ?? { records: [], events: [] });
  let approvals: ApprovalState = structuredClone(initialApprovals);
  const approvalPolicy = options.approvalPolicy ? structuredClone(options.approvalPolicy) : undefined;
  const initialCheckIns = structuredClone(options.checkInState ?? { records: [] });
  let checkIns: CheckInState = structuredClone(initialCheckIns);
  const checkInPolicy = options.checkInPolicy ? structuredClone(options.checkInPolicy) : undefined;
  const verificationPolicy = options.verificationPolicy ? structuredClone(options.verificationPolicy) : undefined;
  const aggregationPolicy = options.aggregationPolicy ? structuredClone(options.aggregationPolicy) : undefined;
  const initialAggregationAudits = structuredClone(options.aggregationAudits ?? []);
  let aggregationAudits: readonly AggregationAudit[] = structuredClone(initialAggregationAudits);
  const completionPolicy = options.completionPolicy ? structuredClone(options.completionPolicy) : undefined;
  const initialCompletions = structuredClone(options.completionState ?? { records: [], events: [] });
  let completions: CompletionState = structuredClone(initialCompletions);
  const historyPolicy = options.historyPolicy ? structuredClone(options.historyPolicy) : undefined;
  const reportPolicy = options.reportPolicy ? structuredClone(options.reportPolicy) : undefined;
  const initialHistory = structuredClone(options.historyState ?? { events: [], coverage: {} });
  let history: HistoryState = structuredClone(initialHistory);
  let revision = 0;
  let generation = 0;
  let context: string | null | undefined;
  let actor: PrototypeActor | null = null;
  const listeners = new Set<() => void>();
  const historyNow = () => (options.businessNow ?? (() => new Date()))().toISOString();
  function recorded(input: Omit<EventInput, "actorName" | "correlationId"> & { actorName?: string | null; correlationId?: string }, nextGoals: readonly PrototypeObjective[]) {
    return appendHistory(history, [{ ...input, actorName: input.actorName === undefined ? prototypeSelf(actor)?.label ?? null : input.actorName, correlationId: input.correlationId ?? input.eventKey }], nextGoals);
  }
  function prepareHistory(input: Omit<EventInput, "actorName" | "correlationId"> & { actorName?: string | null; correlationId?: string }, nextGoals: readonly PrototypeObjective[]) {
    try { return recorded(input, nextGoals); } catch { throw new HistoryError("INVALID_DATA", "History could not be recorded. No changes saved."); }
  }
  const canCreate = options.canCreate ?? true;
  function assertContext() { if (context === null) throw new Error("Goal workspace session unavailable"); }
  const isHR = () => context !== null && (!actor || actor.role === "hr");
  const goalAccess = () => ({ assign: isHR() && (options.createGoal ?? true), propose: context !== null && actor?.personalAccess !== false && !!prototypeSelf(actor) && (options.proposeGoal ?? actor?.proposeGoal ?? actor?.role === "employee") });
  function visiblePlans() { return !isHR() ? plans.filter(plan => plan.canViewDetails && ["draft", "active"].includes(plan.status)) : plans; }
  function visibleObjectives() { return !isHR() ? objectives.filter(row => row.ownerId === prototypeSelf(actor)?.id && visiblePlans().some(plan => plan.id === row.planId)) : objectives; }
  function getPersonalSelf() {
    if (context === null || !actor?.id || actor.personalAccess === false) return null;
    const self = prototypeSelf(actor);
    return self ? { id: self.id, name: self.label } : null;
  }
  function personalRows() {
    const self = getPersonalSelf();
    return !self ? [] : objectives.filter(row => row.ownerId === self.id && plans.some(plan => plan.id === row.planId && plan.canViewDetails === true));
  }
  function detailRows() {
    if (!getPersonalSelf()) return [];
    return objectives.filter(g => g.ownerId === getPersonalSelf()!.id && plans.some(p => p.id === g.planId && p.canViewDetails) || canReadDelegatedDetails(checkInContext(), g));
  }
  function projectedPlans() { return visiblePlans().map(plan => ({ ...plan, visibleObjectives: visibleObjectives().filter(row => row.planId === plan.id).length })); }
  function projectedObjectives() { return visibleObjectives().map(row => ({ ...row, planTitle: plans.find(plan => plan.id === row.planId)?.title ?? null })); }
  async function finishRead<T>(value: T, signal: AbortSignal, requested: number): Promise<T> {
    await Promise.resolve(); signal.throwIfAborted(); assertContext();
    if (requested !== generation) throw new Error("Goal workspace session changed");
    return value;
  }
  const plansAdapter: PlansAdapter = {
    async list(query, signal) {
      signal.throwIfAborted(); assertContext();
      if (!isHR()) throw new Error("Goal Plans unavailable");
      return finishRead(filterPlans(projectedPlans(), query, canCreate), signal, generation);
    },
    async detail(id, signal) {
      signal.throwIfAborted(); assertContext();
      if (!isHR()) throw new Error("Goal Plan unavailable");
      const plan = projectedPlans().find(item => item.id === id && item.canViewDetails);
      if (!plan) throw new Error("Plan unavailable");
      return finishRead(structuredClone(plan), signal, generation);
    },
  };
  const objectivesAdapter: ObjectivesAdapter = {
    async list(query, signal) {
      signal.throwIfAborted(); assertContext();
      const data = localList(projectedObjectives(), query);
      return finishRead({ ...data, plans: visiblePlans().map(({ id, title }) => ({ id, title })), access: { createGoal: goalAccess().assign, proposeGoal: options.proposeGoal ?? goalAccess().propose } }, signal, generation);
    },
  };
  const createAdapter: CreatePlanAdapter = {
    async create(input) {
      const requested = generation;
      if (!canCreate || !isHR()) throw new CreatePlanError("You do not have permission to create Goal Plans.", true);
      const fields = ["title", "description", "startDate", "endDate", "approvalRequired", "graceDays"];
      if (!input || typeof input !== "object" || Object.keys(input).some(key => !fields.includes(key)) ||
        typeof input.title !== "string" || typeof input.description !== "string" ||
        typeof input.startDate !== "string" || typeof input.endDate !== "string" ||
        input.approvalRequired !== true || !Number.isSafeInteger(input.graceDays)) {
        throw new CreatePlanError("Check the plan fields and try again.", true);
      }
      const values = { ...input, graceDays: String(input.graceDays) };
      if (Object.keys(validatePlan(values)).length) throw new CreatePlanError("Check the plan fields and try again.", true);
      let id: string;
      try { id = (options.createId ?? (() => crypto.randomUUID()))(); }
      catch { throw new CreatePlanError("Unable to prepare a prototype plan. Please try again.", true); }
      if (!id || plans.some(plan => plan.id === id)) throw new CreatePlanError("Unable to prepare a unique prototype plan. Please try again.", true);
      const plan: PlanDetail = { ...toInput(values), id, status: "draft", visibleObjectives: 0, canViewDetails: true, version: 1 };
      if (requested !== generation) throw new CreatePlanError("Your session changed. Reopen Goal Plans before trying again.", true);
      plans = [...plans, plan];
      revision++;
      // Failures after this point must never be reported as a definite no-write.
      listeners.forEach(listener => listener());
      return structuredClone(plan);
    },
  };
  const objectiveCreateAdapter: Adapter = {
    async options(query, signal) {
      signal.throwIfAborted(); assertContext();
      return finishRead(creationOptions(query, plans, objectives, actor, goalAccess()), signal, generation);
    },
    async create(input) {
      const requested = generation;
      const guardedRevision = revision;
      if (context === null) throw new CreateObjectiveError("Your session is unavailable. Reopen Objectives.");
      const keys = ["mode", "planId", "scope", "title", "description", "ownerId", "departmentId", "teamId", "parentId", "standaloneReason"];
      if (!input || typeof input !== "object" || Object.keys(input).some(key => !keys.includes(key)) ||
        Object.values(input).some(value => typeof value !== "string") || !["assign", "propose"].includes(input.mode) ||
        typeof input.title !== "string" || typeof input.description !== "string" ||
        !["organization", "department", "team", "individual"].includes(input.scope) ||
        (input.mode === "propose" && ["ownerId", "departmentId", "teamId"].some(key => key in input))) {
        throw new CreateObjectiveError("Check the Objective fields and try again.");
      }
      const fields: FormFields = {
        mode: input.mode, planId: input.planId, scope: input.scope, title: input.title, description: input.description,
        ownerId: input.mode === "propose" ? prototypeSelf(actor)?.id ?? "" : input.ownerId ?? "",
        departmentId: input.departmentId ?? "", teamId: input.teamId ?? "", parentId: input.parentId ?? "", standaloneReason: input.standaloneReason ?? "",
      };
      const eligible = creationOptions(fields, plans, objectives, actor, goalAccess());
      const error = validateObjective(fields, eligible);
      if (error) throw new CreateObjectiveError(error);
      let id: string;
      try { id = (options.createId ?? (() => crypto.randomUUID()))(); }
      catch { throw new CreateObjectiveError("Unable to prepare a unique Objective. Try again."); }
      if (!id || objectives.some(goal => goal.id === id)) throw new CreateObjectiveError("Unable to prepare a unique Objective. Try again.");
      const row: CreatedObjective = {
        id, title: input.title.trim(), description: input.description.trim(), planId: fields.planId,
        planTitle: eligible.plans.find(plan => plan.id === fields.planId)!.label, scope: input.scope,
        ownerId: fields.ownerId, ownerName: eligible.owners.find(owner => owner.id === fields.ownerId)!.label,
        parentId: fields.parentId || null, departmentId: fields.departmentId || null, teamId: fields.teamId || null,
        standaloneReason: fields.standaloneReason.trim() || null, status: "draft", approval: "not_submitted",
        aggregationMode: "own_key_results", reportedProgress: 0, verifiedProgress: null, version: 1, canViewDetails: true,
      };
      if (requested !== generation) throw new CreateObjectiveError("Your session changed. Reopen Objectives.");
      // One synchronous mutation after revalidation; reads and writes share this collection.
      const goal = { ...row, keyResults: [], definitionAccess: true, workflow: { revision: 0, currentSubmissionId: null }, checkInRevision: 0, knownCheckInHistory: true, completion: { revision: 0, currentRequestId: null, confirmedCompletionId: null, completedAt: null } };
      const nextGoals = [...objectives, goal];
      let nextHistory;
      try { nextHistory = prepareHistory({ goalId: row.id, eventKey: `definition:${row.id}:1`, type: "goal_created", category: "definition", occurredAt: historyNow(), before: null, after: goal, workflow: { from: null, to: "draft" }, created: true, definition: true }, nextGoals); }
      catch { throw new CreateObjectiveError("History could not be recorded. No changes saved."); }
      if (requested !== generation || revision !== guardedRevision) throw new CreateObjectiveError("Your Goal workspace changed. Reload before creating the Objective.");
      objectives = nextGoals; history = nextHistory; revision++;
      // Errors after this boundary must never claim definitelyNotWritten.
      try { listeners.forEach(listener => listener()); }
      catch { throw new Error("Objective recorded; refresh notification failed"); }
      return structuredClone(row);
    },
  };
  function projectDetail(id: string, personal = false): GoalDetail {
    if (context === null) throw new DetailError("UNAUTHENTICATED", "Sign in to access your Goal workspace.", true);
    const row = (personal ? detailRows() : visibleObjectives()).find(item => item.id === id && item.canViewDetails);
    if (!row) throw new DetailError("GOAL_UNAVAILABLE", "Goal unavailable.", true);
    const plan = (personal ? plans : visiblePlans()).find(item => item.id === row.planId && item.canViewDetails);
    const parent = row.parentId ? (isHR() ? visibleObjectives() : personal ? personalRows() : visibleObjectives()).find(item => item.id === row.parentId && item.canViewDetails && item.planId === row.planId && rank[item.scope] < rank[row.scope]) : null;
    const permitted = row.definitionAccess === true && Array.isArray(row.keyResults) && row.keyResults.every(validDefinition) && (isHR() || row.ownerId === prototypeSelf(actor)?.id);
    let aggregation;
    try { aggregation = aggregationView(aggregationContext(), id); } catch { /* Configuration capabilities remain unavailable. */ }
    const goal: GoalDetail = {
      // Explicit projection excludes hidden parentId and private prototype metadata.
      id: row.id, title: row.title, description: row.description, planId: row.planId, planTitle: plan?.title ?? null,
      scope: row.scope, ownerId: row.ownerId ?? null, ownerName: row.ownerName, status: row.status, approval: row.approval,
      reportedProgress: row.reportedProgress, verifiedProgress: row.verifiedProgress, unverified: row.unverified, canViewDetails: true,
      planStatus: plan?.status ?? null, version: row.version ?? null, aggregationMode: row.aggregationMode ?? null,
      parent: parent ? { id: parent.id, title: parent.title } : null,
      alignment: parent ? "aligned" : row.parentId ? "unavailable" : row.parentId === null && row.scope === "organization" ? "root" :
        row.parentId === null && row.standaloneReason?.trim() ? "standalone" : "unavailable",
      standaloneReason: !row.parentId ? row.standaloneReason ?? null : null,
      keyResults: structuredClone(row.keyResults ?? []).map(kr => ({ ...kr, canEdit: permitted && kr.canEdit === true && validDefinition(kr) })),
      aggregationConfiguration: aggregation?.current,
      access: { addKR: permitted && Array.isArray(row.keyResults) && row.keyResults.every(validDefinition), ...(aggregation ? { viewAggregation: true, configureAggregation: aggregation.canConfigure } : {}) },
    };
    // Capabilities are projected from current state; the write revalidates independently.
    goal.access.addKR = editable(goal);
    goal.keyResults = goal.keyResults.map(kr => ({ ...kr, canEdit: editable(goal, kr) }));
    return goal;
  }
  function detailAdapterForContext(expectedContext = context, personal = false): DetailAdapter {
    const requested = generation;
    function assertCurrent() {
      if (context !== expectedContext || requested !== generation || context === null) throw new DetailError("UNAUTHENTICATED", "Your Goal workspace session changed.", true);
    }
    async function write(id: string, krId: string | null, input: KRWrite): Promise<GoalDetail> {
      assertCurrent();
      const guardedRevision = revision;
      const before = projectDetail(id, personal);
      const kr = krId === null ? undefined : before.keyResults.find(item => item.id === krId);
      if (krId !== null && !kr) throw new DetailError("KR_UNAVAILABLE", "Key Result unavailable.", true);
      const keys = ["title", "type", "baseline", "target", "unit", "evidenceRequired", "expectedVersion"];
      if (!input || typeof input !== "object" || Object.keys(input).length !== keys.length || Object.keys(input).some(key => !keys.includes(key)) ||
        !validDefinition(input) || !Number.isSafeInteger(input.expectedVersion) || input.expectedVersion < 1) throw new DetailError("INVALID_KEY_RESULT", "Check the Key Result definition.", true);
      if (before.version !== input.expectedVersion) throw new DetailError("STALE_VERSION", "This Goal changed. Reload it before saving.", true);
      if (!editable(before, kr)) throw new DetailError("MEASUREMENT_LOCKED", "Definition changes are locked for this Goal.", true);
      const definition = parseDefinition({ ...input, baseline: String(input.baseline), target: String(input.target) });
      let nextId: string;
      try { nextId = krId ?? (options.createId ?? (() => crypto.randomUUID()))(); }
      catch { throw new DetailError("INVALID_KEY_RESULT", "Unable to prepare a unique Key Result.", true); }
      if (!nextId || (!krId && before.keyResults.some(item => item.id === nextId))) throw new DetailError("INVALID_KEY_RESULT", "Unable to prepare a unique Key Result.", true);
      assertCurrent();
      // All checks and the definition/version update are synchronous in the prototype.
      const next = { ...definition, id: nextId, reportedActual: null, verifiedActual: null,
        reportedProgress: 0, verifiedProgress: null, hasCheckIns: false, canEdit: true };
      const nextGoals = objectives.map(row => row.id === id ? { ...row, version: input.expectedVersion + 1,
        keyResults: krId ? row.keyResults!.map(item => item.id === krId ? next : item) : [...row.keyResults!, next] } : row);
      let nextHistory;
      try { nextHistory = prepareHistory({ goalId: id, eventKey: `definition:${id}:${input.expectedVersion + 1}`, type: krId ? "key_result_updated" : "key_result_added", category: "definition", occurredAt: historyNow(), before: objectives.find(g => g.id === id)!, after: nextGoals.find(g => g.id === id)!, definition: true,
        measurement: { krTitle: definition.title, actual: null, baseline: definition.baseline, target: definition.target, unit: definition.unit, sequence: null, correctsSequence: null, status: null } }, nextGoals); }
      catch { throw new DetailError("INVALID_DATA", "History could not be recorded. No changes saved.", true); }
      assertCurrent();
      if (revision !== guardedRevision) throw new DetailError("STALE_VERSION", "The Goal workspace changed. Reload before saving.", true);
      objectives = nextGoals; history = nextHistory;
      revision++;
      const receipt = projectDetail(id, personal);
      // A failed subscriber cannot turn a known successful save into a rejected write.
      for (const listener of listeners) { try { listener(); } catch { /* The authoritative receipt remains available. */ } }
      return receipt;
    }
    return {
      async get(id, signal) { assertCurrent(); signal.throwIfAborted(); const detail = projectDetail(id, personal); return finishRead(detail, signal, requested); },
      add: (id, input) => write(id, null, input), edit: (id, krId, input) => write(id, krId, input),
    };
  }
  function approvalContext() { return { goals: objectives, plans, state: approvals, actor, policy: approvalPolicy, aggregationPolicy }; }
  function checkInContext() { return { goals: objectives, plans, actor, state: checkIns, policy: checkInPolicy, approvals: approvalContext(), now: (options.businessNow ?? (() => new Date()))() }; }
  function aggregationContext() { return { ...checkInContext(), aggregationPolicy }; }
  function aggregationAdapterForContext(expectedContext = context): AggregationAdapter {
    const requested = generation;
    function assertCurrent() { if (context !== expectedContext || requested !== generation || context === null) throw new AggregationError("UNAUTHENTICATED", "Your Goal workspace session changed."); }
    return {
      async get(id, signal) { assertCurrent(); signal.throwIfAborted(); return finishRead(aggregationView(aggregationContext(), id), signal, requested); },
      async save(id, input) {
        assertCurrent(); const guardedRevision = revision; let next;
        try { next = saveAggregation(aggregationContext(), id, input); }
        catch (error) { if (error instanceof AggregationError) throw error; throw new AggregationError("INVALID_DATA", "Configuration could not be validated."); }
        const nextHistory = prepareHistory({ goalId: id, eventKey: `aggregation:${id}:${next.audit.version}`, type: "aggregation_changed", category: "aggregation", occurredAt: next.audit.at, before: objectives.find(g => g.id === id)!, after: next.goals.find(g => g.id === id)!, reason: next.audit.reason, configuration: next.audit.configuration }, next.goals);
        assertCurrent(); if (revision !== guardedRevision) throw new AggregationError("STALE_REVISION", "The Goal workspace changed. Reload before saving.");
        objectives = next.goals; aggregationAudits = [...aggregationAudits, next.audit]; history = nextHistory; revision++;
        for (const listener of listeners) { try { listener(); } catch { /* Receipt remains authoritative after a committed write. */ } }
        return structuredClone(next.result);
      },
    };
  }
  function verificationContext() { return { ...checkInContext(), verificationPolicy }; }
  function completionContext() { return { ...verificationContext(), aggregationPolicy, completionPolicy, completionState: completions }; }
  function historyContext() { return { goals: objectives, plans, actor, state: history, policy: historyPolicy, canReadSource(source: import("./history.types").HistorySource, id: string) {
    try { return source.kind === "approval" ? approvalWorkspace(approvalContext()).submissions.some(r => r.id === source.id && r.goalId === id) : completionWorkspace(completionContext()).requests.some(r => r.id === source.id && r.goalId === id); } catch { return false; }
  } }; }
  function historyAdapterForContext(expectedContext = context): HistoryAdapter {
    const requested = generation;
    function assertCurrent() { if (context === null || context !== expectedContext || requested !== generation) throw new HistoryError("UNAUTHENTICATED", "Your Goal workspace session changed."); }
    // Cursor context is private, scoped to this adapter and authentication generation.
    const issued = new Set<string>();
    const cursorKey = (goalId: string, q: import("./history.types").Query) => JSON.stringify([goalId, q.category ?? null, q.from ?? null, q.to ?? null, q.limit, q.beforeSequence, q.snapshotThrough]);
    return {
      async options(signal) { assertCurrent(); signal.throwIfAborted(); return finishRead(structuredClone(historyOptions(historyContext())), signal, requested); },
      async history(id, q, signal) {
        assertCurrent(); signal.throwIfAborted();
        if (q.beforeSequence !== undefined && !issued.has(cursorKey(id, q))) throw new HistoryError("STALE_CURSOR", "History context changed. Reload history.");
        let page;
        try { page = historyPage(historyContext(), id, q); } catch (error) { if (error instanceof HistoryError) throw error; throw new HistoryError("INVALID_DATA", "Historical records could not be validated."); }
        const result = await finishRead(structuredClone(page), signal, requested);
        if (result.nextBeforeSequence !== null) issued.add(cursorKey(id, { ...q, beforeSequence: result.nextBeforeSequence, snapshotThrough: result.snapshotThrough }));
        return result;
      },
    };
  }
  function reportAdapterForContext(expectedContext = context): ReportAdapter {
    const requested = generation;
    function assertCurrent() {
      if (context === null || context !== expectedContext || requested !== generation || !actor?.id) throw new ReportError("UNAUTHENTICATED", "Your Goal reporting session changed.");
    }
    function read(query: import("./reports.types").Query) {
      assertCurrent();
      let historyIds = new Set<string>();
      try { historyIds = new Set(historyOptions(historyContext()).goals.map(g => g.id)); } catch { /* Independent history access remains unavailable. */ }
      return reportFor({ actor, goals: isHR() ? objectives : detailRows(), plans, policy: reportPolicy, verification: verificationContext(), asOf: historyNow(),
        canViewDetails(id) { try { projectDetail(id, !isHR()); return true; } catch { return false; } }, canViewHistory: id => historyIds.has(id) }, query);
    }
    return {
      async get(query, signal) { assertCurrent(); signal.throwIfAborted(); return finishRead(structuredClone(read(query)), signal, requested); },
      async exportCsv(query, signal) {
        assertCurrent(); signal.throwIfAborted();
        const guarded = revision;
        // Fresh projection rechecks the independent capability; never export the UI page/cache.
        const report = await finishRead(read(query), signal, requested);
        assertCurrent(); signal.throwIfAborted();
        if (revision !== guarded) throw new ReportError("STALE_REPORT", "Your Goal workspace changed. Request a fresh export.");
        return new Blob([csvFor(report)], { type: "text/csv;charset=utf-8" });
      },
    };
  }
  function completionAdapterForContext(expectedContext = context): CompletionAdapter {
    const requested = generation;
    function assertCurrent() { if (context === null || expectedContext !== context || requested !== generation) throw new CompletionError("UNAUTHENTICATED", "Your Goal workspace session changed."); }
    async function write(goalId: string, id: string | null, input: import("./completion.types").RequestBody | import("./completion.types").DecisionBody) {
      assertCurrent(); const guardedRevision = revision; let next;
      try { next = mutateCompletion(completionContext(), goalId, id, input, options.createId ?? (() => crypto.randomUUID())); }
      catch (error) { if (error instanceof CompletionError) throw error; throw new CompletionError("INVALID_DATA", "Completion proof could not be validated."); }
      const before = objectives.find(g => g.id === goalId)!, after = next.goals.find(g => g.id === goalId)!;
      const source = next.state.records.find(r => r.id === next.result.requestId)!, event = next.state.events.find(e => e.requestId === source.id);
      const key = `completion:${source.id}:${next.result.completionRevision}`;
      const nextHistory = prepareHistory({ goalId, eventKey: key, type: `completion_${next.result.requestStatus === "pending" ? "requested" : next.result.requestStatus}`, category: "completion", occurredAt: event?.at ?? source.requestedAt, before, after, reason: event?.reason ?? source.reason, workflow: { from: id === null ? "none" : before.status, to: next.result.requestStatus === "pending" ? "pending" : next.result.requestStatus === "rejected" ? "rejected" : after.status }, source: { kind: "completion", id: source.id } }, next.goals);
      const parentEvents: EventInput[] = next.recalculatedGoalIds.filter(id => id !== goalId).map(id => ({ goalId: id, eventKey: key, correlationId: key, type: "progress_recalculated", category: "aggregation", occurredAt: event!.at, actorName: "System", before: objectives.find(g => g.id === id)!, after: next.goals.find(g => g.id === id)! }));
      let committedHistory;
      try { committedHistory = appendHistory(nextHistory, parentEvents, next.goals); }
      catch { throw new CompletionError("INVALID_DATA", "History could not be recorded. No changes saved."); }
      // No await between proof/graph validation and the single Plan-wide commit.
      assertCurrent();
      if (revision !== guardedRevision) throw new CompletionError("STALE_REVISION", "The shared Plan state changed. Reload and review again.");
      objectives = next.goals; completions = next.state; history = committedHistory; revision++;
      for (const listener of listeners) { try { listener(); } catch { /* A committed decision must never be repeated after a refresh error. */ } }
      return structuredClone(next.result);
    }
    return { async load(signal) { assertCurrent(); signal.throwIfAborted(); return finishRead(completionWorkspace(completionContext()), signal, requested); }, request: (id, input) => write(id, null, input), decide: (goalId, id, input) => write(goalId, id, input) };
  }
  function getCompletionSummary(planId: string | null) {
    try { const w = completionWorkspace(completionContext()); return { allowed: w.available, count: w.available ? w.requests.filter(r => r.canDecide && r.status === "pending" && (planId === null || r.planId === planId)).length : null }; }
    catch { return { allowed: false, count: null }; }
  }
  function verificationAdapterForContext(expectedContext = context): VerificationAdapter {
    const requested = generation;
    function assertCurrent() { if (context !== expectedContext || requested !== generation || context === null) throw new VerificationError("UNAUTHENTICATED", "Your Goal workspace session changed."); }
    return {
      async list(signal) { assertCurrent(); signal.throwIfAborted(); return finishRead(verificationWorkspace(verificationContext()), signal, requested); },
      async decide(goalId, krId, id, input) {
        assertCurrent(); const guardedRevision = revision; let next;
        try { next = decideVerification(verificationContext(), goalId, krId, id, input); }
        catch (error) { if (error instanceof VerificationError) throw error; throw new VerificationError("INVALID_DATA", "Verification could not be validated."); }
        const record = next.state.records.find(r => r.id === id)!;
        const audit = next.state.decisions!.find(d => d.checkInId === id)!;
        const definition = record.submission?.definition;
        const previous = record.correctsId ? next.state.records.find(r => r.id === record.correctsId && r.goalId === goalId && r.krId === krId) : null;
        const nextHistory = prepareHistory({ goalId, eventKey: `verification:${id}:${audit.revision}`, type: `verification_${audit.decision}`, category: "verification", occurredAt: audit.at, before: objectives.find(g => g.id === goalId)!, after: next.goals.find(g => g.id === goalId)!, reason: audit.reason, actorName: audit.verifierName,
          measurement: { krTitle: definition?.title ?? null, actual: record.actual, baseline: definition?.baseline ?? null, target: definition?.target ?? null, unit: definition?.unit ?? null, sequence: record.sequence, correctsSequence: previous?.sequence ?? null, status: audit.decision }, evidenceLinks: record.evidenceLinks }, next.goals);
        assertCurrent(); if (revision !== guardedRevision) throw new VerificationError("STALE_REVISION", "The Goal workspace changed. Reload before saving.");
        objectives = next.goals; checkIns = next.state; history = nextHistory; revision++;
        for (const listener of listeners) { try { listener(); } catch { /* A refresh failure cannot repeat a committed decision. */ } }
        return structuredClone(next.result);
      },
    };
  }
  function getVerificationSummary(planId: string | null) {
    try { const w = verificationWorkspace(verificationContext()); return { allowed: w.available, count: w.available ? w.requests.filter(r => r.canVerify && r.status === "pending" && (planId === null || r.planId === planId)).length : null }; }
    catch { return { allowed: false, count: null }; }
  }
  function checkInAdapterForContext(expectedContext = context): CheckInAdapter {
    const requested = generation;
    function assertCurrent() { if (context !== expectedContext || requested !== generation || context === null) throw new CheckInError("UNAUTHENTICATED", "Your Goal workspace session changed."); }
    return {
      async list(signal) { assertCurrent(); signal.throwIfAborted(); return finishRead(checkInWorkspace(checkInContext()), signal, requested); },
      async submit(goalId, krId, input) {
        assertCurrent(); const guardedRevision = revision; let next;
        try { next = appendCheckIn(checkInContext(), goalId, krId, input, options.createId ?? (() => crypto.randomUUID())); }
        catch (error) { if (error instanceof CheckInError) throw error; throw new CheckInError("INVALID_DATA", "The check-in could not be validated."); }
        assertCurrent();
        // One synchronous shared-store commit; no verification or completion mutation.
        const record = next.result.record, definition = next.state.records.find(r => r.id === record.id)!.submission!.definition;
        const previous = record.correctsId ? checkIns.records.find(r => r.id === record.correctsId && r.goalId === goalId && r.krId === krId) : null;
        const nextHistory = prepareHistory({ goalId, eventKey: `measurement:${record.id}`, type: record.correctsId ? "check_in_corrected" : "check_in_submitted", category: "measurement", occurredAt: record.submittedAt, before: objectives.find(g => g.id === goalId)!, after: next.goals.find(g => g.id === goalId)!, reason: record.comment,
          measurement: { krTitle: definition.title, actual: record.actual, baseline: definition.baseline, target: definition.target, unit: definition.unit, sequence: record.sequence, correctsSequence: previous?.sequence ?? null, status: "pending" }, evidenceLinks: record.evidenceLinks }, next.goals);
        assertCurrent(); if (revision !== guardedRevision) throw new CheckInError("STALE_REVISION", "The Goal workspace changed. Reload before saving.");
        objectives = next.goals; checkIns = next.state; history = nextHistory; revision++;
        for (const listener of listeners) { try { listener(); } catch { /* The successful receipt remains authoritative. */ } }
        return structuredClone(next.result);
      },
    };
  }
  function approvalAdapterForContext(expectedContext = context): ApprovalAdapter {
    const requested = generation;
    function assertCurrent() {
      if (context !== expectedContext || requested !== generation || context === null) throw new ApprovalError("UNAUTHENTICATED", "Your Goal workspace session changed.");
    }
    return {
      async list(signal) {
        assertCurrent(); signal.throwIfAborted();
        return finishRead(approvalWorkspace(approvalContext()), signal, requested);
      },
      async mutate(id, action, input) {
        assertCurrent();
        const guardedRevision = revision;
        let next;
        try { next = mutateApproval(approvalContext(), id, action, input, options.createId ?? (() => crypto.randomUUID())); }
        catch (error) { if (error instanceof ApprovalError) throw error; throw new ApprovalError("INVALID_DATA", "Workflow state could not be validated."); }
        assertCurrent();
        const before = objectives.find(g => g.id === id)!, after = next.goals.find(g => g.id === id)!;
        const record = action === "submit" ? next.state.records.find(r => r.id === after.workflow?.currentSubmissionId)! : next.state.records.find(r => r.goalId === id && (r.id === input.submissionId || next.state.events.some(e => e.submissionId === r.id && e.status === "activated" && e.revision === after.workflow?.revision)))!;
        const event = action === "submit" ? null : next.state.events.find(e => e.goalId === id && e.revision === after.workflow?.revision)!;
        const type = action === "submit" ? "approval_submitted" : action === "activate" ? "goal_activated" : `approval_${event!.status}`;
        const nextHistory = prepareHistory({ goalId: id, eventKey: `approval:${id}:${after.workflow!.revision}`, type, category: action === "activate" ? "lifecycle" : "approval", occurredAt: event?.at ?? record.submittedAt, before, after, reason: event?.reason, workflow: { from: action === "activate" ? before.status : before.approval, to: action === "activate" ? after.status : after.approval }, source: { kind: "approval", id: record.id } }, next.goals);
        // Publish Goal state, source records and history snapshots atomically.
        assertCurrent(); if (revision !== guardedRevision) throw new ApprovalError("STALE_REVISION", "The Goal workspace changed. Reload before saving.");
        objectives = next.goals; approvals = next.state; history = nextHistory; revision++;
        for (const listener of listeners) { try { listener(); } catch { /* Successful writes remain successful. */ } }
        return { simulated: true };
      },
    };
  }
  function getApprovalSummary(planId: string | null) {
    try {
      const workspace = approvalWorkspace(approvalContext());
      return { allowed: true, count: workspace.submissions.filter(s => s.canDecide && s.status === "pending" && (planId === null || s.snapshot.planId === planId)).length };
    } catch { return { allowed: false, count: null }; }
  }
  function myGoalsAdapterForContext(expectedContext = context): MyGoalsAdapter {
    const requested = generation;
    return {
      async list(query, signal) {
        signal.throwIfAborted();
        if (context !== expectedContext || requested !== generation || context === null) throw new MyGoalsError("UNAUTHENTICATED", "Your Goal workspace session changed.");
        const self = getPersonalSelf();
        if (!self) throw new MyGoalsError("FORBIDDEN", "Accountable Employee context is unavailable.");
        try { validateQuery(query); } catch { throw new MyGoalsError("INVALID_QUERY", "Check your personal Goal filters."); }
        const authorizedPlans = plans.filter(plan => plan.canViewDetails === true);
        if (query.planId && !authorizedPlans.some(plan => plan.id === query.planId)) throw new MyGoalsError("PLAN_UNAVAILABLE", "Goal Plan unavailable.");
        const rows = personalRows();
        if (rows.length > MAX_PERSONAL_GOALS) throw new MyGoalsError("INCOMPLETE_DATA", "The complete personal Goal population is unavailable.");
        const personal: PersonalGoal[] = rows.map(row => projectDetailForSummary(row, authorizedPlans));
        const filtered = filterOwned(personal, self.id, query);
        const data = { self, goals: filtered.slice((query.page - 1) * query.limit, query.page * query.limit),
          plans: authorizedPlans.map(({ id, title }) => ({ id, title })), summary: summarize(personal, true),
          pagination: { page: query.page, limit: query.limit, total: filtered.length },
          access: { proposeGoal: goalAccess().propose && authorizedPlans.some(plan => ["draft", "active"].includes(plan.status)) } };
        try {
          // Validate the entire authorized population too, including off-page records.
          for (const goal of personal) verifyPage({ ...data, goals: [goal], pagination: { page: 1, limit: 1, total: personal.length } }, self.id, { search: "", planId: "", status: "all", page: 1, limit: 1 });
          if (new Set(personal.map(goal => goal.id)).size !== personal.length) throw Error("Duplicate Goals");
          verifyPage(data, self.id, query);
        } catch { throw new MyGoalsError("INVALID_DATA", "Personal Goal data is inconsistent."); }
        return finishRead(structuredClone(data), signal, requested);
      },
    };
  }
  function projectDetailForSummary(row: PrototypeObjective, authorizedPlans: readonly PlanDetail[]): PersonalGoal {
    const plan = authorizedPlans.find(item => item.id === row.planId)!;
    const parent = row.parentId ? (isHR() ? visibleObjectives() : personalRows()).find(item => item.id === row.parentId && item.canViewDetails === true && item.planId === row.planId && rank[item.scope] < rank[row.scope]) : null;
    return {
      id: row.id, title: row.title, description: row.description, planId: row.planId, planTitle: plan.title, planStatus: plan.status,
      scope: row.scope, ownerId: row.ownerId!, ownerName: row.ownerName, status: row.status, approval: row.approval ?? null,
      reportedProgress: row.reportedProgress, verifiedProgress: row.verifiedProgress, unverified: row.unverified, canViewDetails: row.canViewDetails,
      parent: parent ? { id: parent.id, title: parent.title } : null,
      alignment: parent ? "aligned" : row.parentId ? "unavailable" : row.parentId === null && row.scope === "organization" ? "root" : row.parentId === null && row.standaloneReason?.trim() ? "standalone" : "unavailable",
      aggregationMode: row.aggregationMode ?? null,
      keyResults: !Array.isArray(row.keyResults) ? null : row.keyResults.map(kr => ({ id: kr.id, title: kr.title, type: kr.type, baseline: kr.baseline, target: kr.target,
        unit: kr.unit, evidenceRequired: kr.evidenceRequired, reportedActual: kr.reportedActual, verifiedActual: kr.verifiedActual,
        reportedProgress: kr.reportedProgress, verifiedProgress: kr.verifiedProgress, unverified: kr.unverified })),
    };
  }
  function alignmentAdapterForContext(expectedContext = context): AlignmentAdapter {
    const requested = generation;
    return {
      async get(planId, signal) {
        signal.throwIfAborted();
        if (context !== expectedContext || requested !== generation || context === null) throw new AlignmentError("UNAUTHENTICATED", "Your Goal workspace session changed.");
        if (!isHR()) throw new AlignmentError("FORBIDDEN", "Alignment is unavailable for this workspace.");
        if (planId !== null && (typeof planId !== "string" || !planId)) throw new AlignmentError("INVALID_QUERY", "Select an authorized Goal Plan.");
        const authorizedPlans = visiblePlans().filter(plan => plan.canViewDetails === true).map(({ id, title, status }) => ({ id, title, status }));
        const selected = planId ?? authorizedPlans[0]?.id ?? null;
        if (selected !== null && !authorizedPlans.some(plan => plan.id === selected)) throw new AlignmentError("PLAN_UNAVAILABLE", "Goal Plan unavailable.");
        // List visibility and detail capability are separate. These are the same
        // authorized rows used by UI 04; canViewDetails controls navigation only.
        const visible = visibleObjectives().filter(goal => authorizedPlans.some(plan => plan.id === goal.planId));
        const rows = visible.filter(goal => goal.planId === selected);
        if (rows.length > MAX_GOALS) throw new AlignmentError("HIERARCHY_LIMIT", "This hierarchy exceeds the supported limit. No partial tree was returned.");
        const byId = new Map<string, PrototypeObjective>();
        for (const row of visible) {
          if (!row.id || byId.has(row.id)) throw new AlignmentError("INVALID_HIERARCHY", "Alignment data is inconsistent.");
          byId.set(row.id, row);
        }
        const goals: AlignmentGoal[] = rows.map(row => {
          let alignment: AlignmentGoal["alignment"] = "invalid", parentId: string | null = null;
          if (row.parentId === null) alignment = row.scope === "organization" ? "root" : row.standaloneReason?.trim() ? "standalone" : "invalid";
          else if (typeof row.parentId === "string" && row.parentId) {
            const parent = byId.get(row.parentId);
            if (!parent) alignment = "unavailable";
            else if (parent.planId === row.planId && Object.hasOwn(rank, parent.scope) && Object.hasOwn(rank, row.scope) && rank[parent.scope] < rank[row.scope]) {
              alignment = "aligned"; parentId = parent.id;
            }
          }
          // Only the authorized direct link is exposed; no private IDs/reasons,
          // check-in data, inferred ancestors, or changes to stored relationships.
          return { id: row.id, title: row.title, description: row.description, planId: row.planId,
            planTitle: authorizedPlans.find(plan => plan.id === row.planId)?.title ?? null, scope: row.scope,
            ownerName: row.ownerName, status: row.status, approval: row.approval, canViewDetails: row.canViewDetails,
            reportedProgress: row.reportedProgress, verifiedProgress: row.verifiedProgress, unverified: row.unverified,
            aggregationMode: row.aggregationMode ?? null, parentId, alignment };
        });
        const data = { planId: selected, plans: authorizedPlans, goals };
        try { buildTree(data); } catch { throw new AlignmentError("INVALID_HIERARCHY", "Alignment data is inconsistent."); }
        return finishRead(structuredClone(data), signal, requested);
      },
    };
  }
  return {
    plansAdapter, createAdapter, objectivesAdapter, objectiveCreateAdapter, detailAdapterForContext, alignmentAdapterForContext, myGoalsAdapterForContext, getPersonalSelf, approvalAdapterForContext, getApprovalSummary, checkInAdapterForContext, verificationAdapterForContext, getVerificationSummary, aggregationAdapterForContext, completionAdapterForContext, getCompletionSummary, historyAdapterForContext, reportAdapterForContext,
    getPlans: () => context === null ? [] : structuredClone(projectedPlans()),
    getObjectives: () => context === null ? [] : structuredClone(projectedObjectives()),
    getSnapshot: () => revision,
    getAccess: () => ({ createPlan: canCreate && isHR(), createGoal: goalAccess().assign, proposeGoal: goalAccess().propose }),
    setContext(next: string | null, nextActor: PrototypeActor | null = null) {
      if (context === next) return;
      context = next; actor = nextActor ? { ...nextActor } : null; generation++; revision++;
      plans = structuredClone(initialPlans);
      objectives = structuredClone(initialObjectives);
      approvals = structuredClone(initialApprovals);
      checkIns = structuredClone(initialCheckIns);
      aggregationAudits = structuredClone(initialAggregationAudits);
      completions = structuredClone(initialCompletions);
      history = structuredClone(initialHistory);
      listeners.forEach(listener => listener());
    },
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
}

export const prototypePlanStore = createPrototypePlanStore();
export const prototypePlansAdapter = prototypePlanStore.plansAdapter;
export const prototypeCreatePlanAdapter = prototypePlanStore.createAdapter;
export const getPrototypePlans = prototypePlanStore.getPlans;
export const getPrototypeObjectives = prototypePlanStore.getObjectives;
export const prototypeObjectivesAdapter = prototypePlanStore.objectivesAdapter;
export const prototypeCreateObjectiveAdapter = prototypePlanStore.objectiveCreateAdapter;
