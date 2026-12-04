import type { PlanDetail, PlansAdapter } from "./plans.types";
import { filterPlans } from "./plans-utils";
import { CreatePlanError, type CreatePlanAdapter } from "./create-plan.types";
import { toInput, validatePlan } from "./create-plan-validation";
import type { ObjectiveRow, ObjectivesAdapter } from "./objectives.types";
import { localList } from "./objectives-utils";
import { getPrototypeObjectiveSeed } from "./prototype-objectives";
import { creationOptions, prototypeSelf, type PrototypeActor, type PrototypeObjective } from "./prototype-goal-eligibility";
import { CreateObjectiveError, type Adapter, type CreatedObjective, type FormFields } from "./create-objective.types";
import { validate as validateObjective } from "./create-objective-validation";

// Seed data for the shared UI 01–04 browser-memory prototype, never an API fallback.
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
export function createPrototypePlanStore(seed: readonly PlanDetail[] = catalogue, options: { canCreate?: boolean; createId?: () => string; objectives?: readonly ObjectiveRow[]; createGoal?: boolean; proposeGoal?: boolean } = {}) {
  const initialPlans = structuredClone(seed) as PlanDetail[];
  let plans: PlanDetail[] = structuredClone(initialPlans);
  const initialObjectives = structuredClone(options.objectives ?? getPrototypeObjectiveSeed()).filter(row => initialPlans.some(plan => plan.id === row.planId));
  let objectives: PrototypeObjective[] = structuredClone(initialObjectives);
  let revision = 0;
  let generation = 0;
  let context: string | null | undefined;
  let actor: PrototypeActor | null = null;
  const listeners = new Set<() => void>();
  const canCreate = options.canCreate ?? true;
  function assertContext() { if (context === null) throw new Error("Goal workspace session unavailable"); }
  const isHR = () => context !== null && (!actor || actor.role === "hr");
  const goalAccess = () => ({ assign: isHR() && (options.createGoal ?? true), propose: context !== null && !!prototypeSelf(actor) && (options.proposeGoal ?? actor?.role === "employee") });
  function visiblePlans() { return actor?.role === "employee" ? plans.filter(plan => plan.canViewDetails && ["draft", "active"].includes(plan.status)) : plans; }
  function visibleObjectives() { return actor?.role === "employee" ? objectives.filter(row => row.ownerId === prototypeSelf(actor)?.id && visiblePlans().some(plan => plan.id === row.planId)) : objectives; }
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
      objectives = [...objectives, row]; revision++;
      // Errors after this boundary must never claim definitelyNotWritten.
      try { listeners.forEach(listener => listener()); }
      catch { throw new Error("Objective recorded; refresh notification failed"); }
      return structuredClone(row);
    },
  };
  return {
    plansAdapter, createAdapter, objectivesAdapter, objectiveCreateAdapter,
    getPlans: () => context === null ? [] : structuredClone(projectedPlans()),
    getObjectives: () => context === null ? [] : structuredClone(projectedObjectives()),
    getSnapshot: () => revision,
    getAccess: () => ({ createPlan: canCreate && isHR(), createGoal: goalAccess().assign, proposeGoal: goalAccess().propose }),
    setContext(next: string | null, nextActor: PrototypeActor | null = null) {
      if (context === next) return;
      context = next; actor = nextActor ? { ...nextActor } : null; generation++; revision++;
      plans = structuredClone(initialPlans);
      objectives = structuredClone(initialObjectives);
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
