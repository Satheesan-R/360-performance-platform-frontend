"use client";

import { useEffect, useState, type FormEvent } from "react";
import api, { getApiErrorMessage } from "@/lib/api";
import { getToken } from "@/lib/auth";
import { reviewerRoleLabels } from "@/lib/reviewer-assignments";
import type { Competency, Kpi } from "@/types/framework-criteria";
import type { RatingScale } from "@/types/framework-scoring";
import type { ReviewerRole } from "@/types/review-cycle";
import type { TemplateSection } from "@/types/review-template";

interface SectionAnswer {
  sectionId: string;
  comments: string;
  evidence: string;
  criteria: { id: string; rating?: number; actual?: number }[];
  questions: { id: string; answer: string }[];
}
interface TaskSummary {
  reviewId: string;
  taskId: string;
  employee: { firstName: string; lastName: string };
  cycle: { name: string };
  role: ReviewerRole;
  status: string;
}
interface TaskDetail {
  version: number;
  name: string;
  status: string;
  answers: SectionAnswer[] | null;
  sections: (TemplateSection & { _id: string })[];
  competencies: Competency[];
  kpis: Kpi[];
  ratingScale: RatingScale;
  evidenceRequired: boolean;
}

const path = "/review-cycles/tasks";
const control = "block w-full rounded-lg border border-slate-300 px-3 py-2";
const button = "rounded-lg border border-slate-300 px-4 py-2 font-medium disabled:opacity-50";
const config = () => ({ headers: { Authorization: `Bearer ${getToken()}` } });

export default function ReviewTasks() {
  const [tasks, setTasks] = useState<TaskSummary[]>();
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1 });
  const [page, setPage] = useState(1);
  const [active, setActive] = useState<TaskSummary>();
  const [detail, setDetail] = useState<TaskDetail>();
  const [included, setIncluded] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [formVersion, setFormVersion] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    api.get(path, { ...config(), signal: controller.signal, params: { page } })
      .then(({ data }) => { setTasks(data.tasks); setPagination(data.pagination); })
      .catch((error) => { if (!controller.signal.aborted) setError(getApiErrorMessage(error)); });
    return () => controller.abort();
  }, [page]);

  function taskPath(task: TaskSummary) {
    return `${path}/${encodeURIComponent(task.reviewId)}/${encodeURIComponent(task.taskId)}`;
  }

  async function open(task: TaskSummary) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const { data } = await api.get<TaskDetail>(taskPath(task), config());
      setIncluded(data.sections.filter((section) =>
        section.required || data.answers?.some((answer) => answer.sectionId === section._id),
      ).map((section) => section._id));
      setActive(task);
      setDetail(data);
      setFormVersion((value) => value + 1);
    } catch (error) {
      setError(getApiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function save(form: HTMLFormElement, submit: boolean) {
    if (!active || !detail || busy) return;
    if (submit && !form.reportValidity()) return;
    const fields = new FormData(form);
    const read = (key: string) => String(fields.get(key) ?? "").trim();
    const number = (key: string) => read(key) === "" ? undefined : Number(read(key));
    const answers = detail.sections.filter((section) => included.includes(section._id)).map((section) => {
      const prefix = section._id;
      const criteria = [...section.competencyIds, ...section.kpiIds].map((id) => ({
        id,
        rating: number(`${prefix}:${id}:rating`),
        actual: number(`${prefix}:${id}:actual`),
      })).filter((item) => item.rating !== undefined || item.actual !== undefined);
      const questions = section.questions.flatMap((question) => {
        const answer = read(`${prefix}:question:${question._id}`);
        return answer ? [{ id: question._id, answer }] : [];
      });
      return { sectionId: prefix, criteria, questions, comments: read(`${prefix}:comments`), evidence: read(`${prefix}:evidence`) };
    });

    setBusy(true);
    setError("");
    setMessage("");
    try {
      const { data } = await api.patch(taskPath(active), { version: detail.version, answers, submit }, config());
      setDetail({ ...detail, ...data });
      setTasks((items) => items?.map((item) => item.taskId === active.taskId ? { ...item, status: data.status } : item));
      setMessage(submit ? "Review submitted." : "Draft saved.");
    } catch (error) {
      setError(getApiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void save(event.currentTarget, true);
  }

  return <section className="space-y-4">
    <h1 className="text-2xl font-bold">Review tasks</h1>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {message && <p role="status" className="text-green-700">{message}</p>}
    {active && detail ? <>
      <button className={button} disabled={busy} onClick={() => { setActive(undefined); setDetail(undefined); setMessage(""); setError(""); }}>Back to tasks</button>
      <button className={button} disabled={busy} onClick={() => void open(active)}>Reload saved answers</button>
      <h2 className="text-lg font-semibold">{detail.name} · {reviewerRoleLabels[active.role]}</h2>
      <p>{active.employee.firstName} {active.employee.lastName}</p>
      <form key={`${active.taskId}:${formVersion}`} onSubmit={submit} className="space-y-4">
        <fieldset disabled={busy || detail.status === "submitted"} className="space-y-4">
          {detail.sections.map((section) => {
            const saved = detail.answers?.find((answer) => answer.sectionId === section._id);
            const selected = included.includes(section._id);
            return <section key={section._id} className="space-y-3 rounded-xl border bg-white p-4">
              <h3 className="font-semibold">{section.title}</h3>
              {!section.required && <label><input type="checkbox" checked={selected} onChange={(event) => {
                setIncluded((ids) => event.target.checked ? [...ids, section._id] : ids.filter((id) => id !== section._id));
              }} /> Complete this optional section</label>}
              <fieldset disabled={!selected} className="space-y-3 disabled:opacity-50">
                {[...detail.competencies.filter((item) => section.competencyIds.includes(item._id)),
                  ...detail.kpis.filter((item) => section.kpiIds.includes(item._id))].map((item) => {
                  const criterion = saved?.criteria.find((answer) => answer.id === item._id);
                  const name = `${section._id}:${item._id}`;
                  return <div key={item._id} className="space-y-2">
                    <label>{item.name} rating<select name={`${name}:rating`} className={control} required defaultValue={criterion?.rating ?? ""}>
                      <option value="">Choose a rating</option>
                      {detail.ratingScale.levels.map((level) => <option key={level.value} value={level.value}>{level.value} · {level.label}</option>)}
                    </select></label>
                    {"targetValue" in item && <label>Actual result · Target {item.targetValue} {item.measurementUnit}
                      <input name={`${name}:actual`} type="number" step="any" className={control} required defaultValue={criterion?.actual} />
                    </label>}
                  </div>;
                })}
                {section.questions.map((question) => <label key={question._id}>{question.prompt}
                  <textarea className={control} name={`${section._id}:question:${question._id}`} maxLength={2000} required={question.required} defaultValue={saved?.questions.find((item) => item.id === question._id)?.answer} />
                </label>)}
                {section.allowComments && <label>Comments<textarea name={`${section._id}:comments`} className={control} maxLength={2000} required={section.commentsRequired} defaultValue={saved?.comments} /></label>}
                <label>Evidence link<input name={`${section._id}:evidence`} className={control} type="url" maxLength={2000} required={detail.evidenceRequired || section.evidenceRequired} defaultValue={saved?.evidence} /></label>
              </fieldset>
            </section>;
          })}
          <div className="flex gap-2">
            <button type="button" className={button} onClick={(event) => { if (event.currentTarget.form) void save(event.currentTarget.form, false); }}>Save draft</button>
            <button type="submit" className={button}>Submit review</button>
          </div>
        </fieldset>
      </form>
    </> : <>
      {tasks?.map((task) => <button key={task.taskId} className={`${button} block w-full text-left`} disabled={busy} onClick={() => void open(task)}>
        {task.employee.firstName} {task.employee.lastName} · {reviewerRoleLabels[task.role]} · {task.cycle.name} · {task.status.replaceAll("_", " ")}
      </button>)}
      {tasks && !tasks.length && <p>No review tasks assigned.</p>}
      {pagination.totalPages > 1 && <div className="flex items-center gap-2">
        <button className={button} disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
        <span>Page {page} of {pagination.totalPages}</span>
        <button className={button} disabled={page >= pagination.totalPages} onClick={() => setPage(page + 1)}>Next</button>
      </div>}
    </>}
  </section>;
}

