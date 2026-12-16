"use client";

import { useEffect, useState, type FormEvent } from "react";
import { getApiErrorMessage } from "@/lib/api";
import { reviewerRoleLabels } from "@/lib/reviewer-assignments";
import { getCycleResults, reassignCycleTask, type CycleResult } from "@/services/review-cycle.service";
import type { Employee } from "@/types/employee";

export default function CycleResults({ cycleId, employees }: { cycleId: string; employees: Employee[] }) {
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<{ reviews: CycleResult[]; pagination: { page: number; totalPages: number } }>();
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    getCycleResults(cycleId, page, controller.signal)
      .then((data) => { setResult(data); setError(""); })
      .catch((error) => { if (!controller.signal.aborted) setError(getApiErrorMessage(error)); });
    return () => controller.abort();
  }, [cycleId, page, reload]);

  async function reassign(event: FormEvent<HTMLFormElement>, review: CycleResult, taskId: string) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setSaving(true);
    setError("");
    try {
      await reassignCycleTask(cycleId, review._id, taskId, {
        reviewerEmployeeId: String(fields.get("reviewer")),
        reason: String(fields.get("reason")),
        version: review.__v,
      });
      setReload((value) => value + 1);
    } catch (error) {
      setError(getApiErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  return <section className="space-y-3 rounded-xl border bg-white p-4">
    <h2 className="text-lg font-semibold">Review results</h2>
    {error && <p role="alert">{error}</p>}
    {!result && !error && <p>Loading results…</p>}
    {result?.reviews.map((review) => <details key={review._id} className="border-b pb-2">
      <summary className="cursor-pointer">
        {review.employeeId?.firstName} {review.employeeId?.lastName} · {review.tasks.filter((task) => task.status === "submitted").length}/{review.tasks.length} submitted
        {review.finalScore !== undefined && ` · Final score ${review.finalScore.toFixed(2)}`}
      </summary>
      <ul className="mt-2 space-y-2 pl-4">
        {review.tasks.map((task) => <li key={task._id}>
          <p className="font-medium">{reviewerRoleLabels[task.role]} · {task.status.replaceAll("_", " ")}{task.score !== undefined && ` · ${task.score.toFixed(2)}`}</p>
          {task.status === "submitted" && task.answers?.map((section, index) => <div key={index} className="whitespace-pre-wrap text-sm text-slate-600">
            {section.comments && <p>{section.comments}</p>}
            {section.questions?.map((question, answerIndex) => <p key={answerIndex}>{question.answer}</p>)}
          </div>)}
          {task.status !== "submitted" && task.role !== "self" && <details className="text-sm">
            <summary>Reassign reviewer</summary>
            <form className="space-y-2 py-2" onSubmit={(event) => void reassign(event, review, task._id)}>
              <label className="block">Replacement reviewer <select name="reviewer" required className="rounded border p-1" defaultValue="">
                <option value="">Choose an employee</option>
                {employees.filter((employee) => employee.user?.status === "active" &&
                  employee._id !== task.reviewerEmployeeId &&
                  employee.employeeNumber !== review.employeeId?.employeeNumber,
                ).map((employee) => <option key={employee._id} value={employee._id}>{employee.firstName} {employee.lastName}</option>)}
              </select></label>
              <label className="block">Reason <input name="reason" maxLength={500} required className="rounded border p-1" /></label>
              <button type="submit" disabled={saving} className="rounded border px-2 py-1">Confirm reassignment</button>
            </form>
          </details>}
        </li>)}
      </ul>
      {!!review.reassignmentHistory?.length && <ul className="mt-2 pl-4 text-sm">
        {review.reassignmentHistory.map((entry) => <li key={entry._id}>Reassigned · {entry.reason}</li>)}
      </ul>}
    </details>)}
    {result && result.pagination.totalPages > 1 && <div className="flex gap-3">
      <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
      <span>Page {page} of {result.pagination.totalPages}</span>
      <button type="button" disabled={page >= result.pagination.totalPages} onClick={() => setPage(page + 1)}>Next</button>
    </div>}
  </section>;
}
