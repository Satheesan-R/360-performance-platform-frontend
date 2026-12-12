"use client";

import { useRouter, useSearchParams } from "next/navigation";
import CreateObjectiveForm from "./create-objective-form";
import { prototypeCreateObjectiveAdapter, prototypePlanStore } from "./prototype-plans";
import { getGoalsSessionSnapshot, useGoalsSession } from "./use-goals-session";
import { usePrototypePlansRevision } from "./use-prototype-plans";
import type { CreatedObjective, Mode } from "./create-objective.types";
import { defaultQuery } from "./my-goals-utils";

export default function CreateObjectivePreview({ mode = "assign" }: { mode?: Mode }) {
  const router = useRouter();
  const params = useSearchParams();
  const session = useGoalsSession(mode === "propose" ? "personal" : "hr");
  const revision = usePrototypePlansRevision();
  const listPath = mode === "propose" ? "/employee/goals/objectives" : "/hr/goals/objectives";
  const personalOrigin = params.get("from") === "my-goals" || !session?.startsWith("employee:");
  const cancelPath = mode === "assign" ? listPath : personalOrigin ? "/employee/goals" : listPath;
  async function openCreated(row: CreatedObjective) {
    // Retry only the authorized read/navigation. Never repeat draft creation.
    if (!session || getGoalsSessionSnapshot() !== session) throw new Error("Goal workspace changed");
    const controller = new AbortController();
    await prototypePlanStore.detailAdapterForContext(session, mode === "propose").get(row.id, controller.signal);
    if (getGoalsSessionSnapshot() !== session) return;
    router.push(`${listPath}/${encodeURIComponent(row.id)}${mode === "propose" && personalOrigin ? "?from=my-goals" : ""}`);
  }
  async function openPersonal(row: CreatedObjective) {
    if (!session || getGoalsSessionSnapshot() !== session) throw new Error("Goal workspace changed");
    const adapter = prototypePlanStore.myGoalsAdapterForContext(session), controller = new AbortController();
    const query = { ...defaultQuery, search: row.title };
    let page = await adapter.list(query, controller.signal);
    while (!page.goals.some(goal => goal.id === row.id) && query.page * query.limit < page.pagination.total) {
      query.page++; page = await adapter.list(query, controller.signal);
    }
    if (!page.goals.some(goal => goal.id === row.id)) throw new Error("Saved proposal unavailable in personal workspace");
    if (getGoalsSessionSnapshot() === session) router.push("/employee/goals");
  }
  if (!session) return <p role="status">Checking your Goal workspace access…</p>;
  return <CreateObjectiveForm key={`${session}:${mode}`} mode={mode} adapter={prototypeCreateObjectiveAdapter}
    initialPlanId={mode === "propose" ? "" : params.get("planId") ?? ""} refreshKey={revision} prototype
    onCancel={() => router.push(cancelPath)} onCheckObjectives={() => router.push(mode === "propose" ? "/employee/goals" : listPath)}
    onDone={mode === "propose" ? openPersonal : openCreated} onDoneLabel={mode === "propose" ? "Back to My Goals" : undefined}
    onViewCreated={mode === "propose" ? openCreated : undefined} />;
}
