import api from "@/lib/api";
import { getToken } from "@/lib/auth";
import type { CycleInput, CycleList, ReviewCycle } from "@/types/review-cycle";
import type { ReviewerRole } from "@/types/review-cycle";

export interface CycleResult {
  _id: string;
  __v: number;
  employeeId: { firstName: string; lastName: string; employeeNumber: string };
  finalScore?: number;
  tasks: { _id: string; reviewerEmployeeId: string; role: ReviewerRole; status: string; score?: number; answers?: { comments: string; questions: { answer: string }[] }[] }[];
  reassignmentHistory?: { _id: string; reason: string; changedAt: string }[];
}

export async function reassignCycleTask(cycleId: string, reviewId: string, taskId: string, values: { reviewerEmployeeId: string; reason: string; version: number }) {
  const path = `/review-cycles/${encodeURIComponent(cycleId)}/results/${encodeURIComponent(reviewId)}/${encodeURIComponent(taskId)}`;
  await api.patch(path, values, config());
}

export async function getCycleResults(cycleId: string, page: number, signal: AbortSignal) {
  const path = `/review-cycles/${encodeURIComponent(cycleId)}/results`;
  return (await api.get<{ reviews: CycleResult[]; pagination: { page: number; totalPages: number } }>(
    path, { ...config(signal), params: { page } },
  )).data;
}
function config(signal?: AbortSignal) {
  const token = getToken();
  if (!token) throw new Error("Your session has expired. Please log in again.");
  return { headers: { Authorization: `Bearer ${token}` }, signal };
}
export async function getReviewCycles(page: number, signal?: AbortSignal) {
  return (await api.get<CycleList>("/review-cycles", { ...config(signal), params: { page, limit: 20 } })).data;
}
export async function getReviewCycle(id: string) {
  return (await api.get<{ cycle: ReviewCycle }>(`/review-cycles/${encodeURIComponent(id)}`, config())).data.cycle;
}
export async function publishReviewCycle(cycle: ReviewCycle) {
  const path = `/review-cycles/${encodeURIComponent(cycle._id)}/publish`;
  return (await api.post<{ cycle: ReviewCycle }>(path, { version: cycle.__v }, config())).data.cycle;
}
export async function saveReviewCycle(values: CycleInput, cycle?: ReviewCycle) {
  const response = cycle
    ? await api.patch<{ cycle: ReviewCycle }>(`/review-cycles/${encodeURIComponent(cycle._id)}`, { ...values, version: cycle.__v }, config())
    : await api.post<{ cycle: ReviewCycle }>("/review-cycles", values, config());
  return response.data.cycle;
}
