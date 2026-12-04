"use client";

import { useRouter, useSearchParams } from "next/navigation";
import CreateObjectiveForm from "./create-objective-form";
import { prototypeCreateObjectiveAdapter, prototypeObjectivesAdapter } from "./prototype-plans";
import { defaultQuery } from "./objectives-utils";
import { useGoalsSession } from "./use-goals-session";
import { usePrototypePlansRevision } from "./use-prototype-plans";
import type { CreatedObjective, Mode } from "./create-objective.types";

export default function CreateObjectivePreview({ mode = "assign" }: { mode?: Mode }) {
  const router = useRouter();
  const params = useSearchParams();
  const session = useGoalsSession(mode === "propose" ? "employee" : "hr");
  const revision = usePrototypePlansRevision();
  const listPath = mode === "propose" ? "/employee/goals/objectives" : "/hr/goals/objectives";
  async function openCreated(row: CreatedObjective) {
    // Retry READ/navigation only. Find the receipt even under duplicate titles.
    const query = { ...defaultQuery, search: row.title.slice(0, 120) };
    const controller = new AbortController();
    let data = await prototypeObjectivesAdapter.list(query, controller.signal);
    while (!data.objectives.some(goal => goal.id === row.id) && query.page * query.limit < data.pagination.total) {
      query.page++;
      data = await prototypeObjectivesAdapter.list(query, controller.signal);
    }
    if (!data.objectives.some(goal => goal.id === row.id)) throw new Error("Created Objective is unavailable in the refreshed list");
    router.push(`${listPath}?${new URLSearchParams({ search: query.search, page: String(query.page) })}`);
  }
  if (!session) return <p role="status">Checking your Goal workspace access…</p>;
  return <CreateObjectiveForm key={`${session}:${mode}`} mode={mode} adapter={prototypeCreateObjectiveAdapter}
    initialPlanId={params.get("planId") ?? ""} refreshKey={revision} prototype
    onCancel={() => router.push(listPath)} onCheckObjectives={() => router.push(listPath)} onDone={openCreated} />;
}
