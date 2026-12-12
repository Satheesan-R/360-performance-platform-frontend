"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Objectives from "./objectives";
import { defaultQuery } from "./objectives-utils";
import type { ObjectiveQuery } from "./objectives.types";
import { prototypeObjectivesAdapter } from "./prototype-plans";
import { usePrototypePlansRevision } from "./use-prototype-plans";
import { useGoalsSession } from "./use-goals-session";

function EmployeeObjectives({ initialQuery }: { initialQuery: ObjectiveQuery }) {
  const router = useRouter();
  const [query, setQuery] = useState<ObjectiveQuery>(initialQuery);
  const revision = usePrototypePlansRevision();
  return <Objectives adapter={prototypeObjectivesAdapter} query={query} onQueryChange={setQuery} refreshKey={revision} prototype
    onPropose={() => router.push("/employee/goals/propose")}
    onView={id => router.push(`/employee/goals/objectives/${encodeURIComponent(id)}`)} />;
}
function QueryObjectives() {
  const params = useSearchParams();
  const page = Number(params.get("page") ?? "1");
  const initialQuery = { ...defaultQuery, search: (params.get("search") ?? "").slice(0, 120), page: Number.isSafeInteger(page) && page > 0 && page <= 100000 ? page : 1 };
  return <EmployeeObjectives key={params.toString()} initialQuery={initialQuery} />;
}
export default function EmployeeObjectivesPreview() {
  const session = useGoalsSession("employee");
  if (!session) return <p role="status">Checking your Goal workspace access…</p>;
  return <Suspense fallback={<p role="status">Loading Objectives…</p>}><QueryObjectives key={session} /></Suspense>;
}
