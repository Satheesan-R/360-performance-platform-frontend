import { ReportError, type Query, type Report, type Row, type Summary, type Group, type Choice } from "./reports.types";
export const MAX_REPORT_ROWS = 2000;
export const defaults: Query = { planId: "", scope: "all", status: "all", departmentId: "", teamId: "", search: "" };
export const scopes = ["organization", "department", "team", "individual"] as const;
export const statuses = ["draft", "active", "completed", "cancelled"] as const;
const bad = (): never => { throw new ReportError("INVALID_DATA", "The complete authorized report could not be validated. Refresh the report."); };
const text = (v: unknown, max = 500): v is string => typeof v === "string" && v.trim().length > 0 && v.length <= max && !/[\u0000-\u001f\u007f]/u.test(v);
const progress = (v: unknown) => v === null || typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 100;
export function validateQuery(q: Query): Query {
  if (!q || typeof q !== "object" || Object.keys(q).length !== Object.keys(defaults).length || Object.keys(q).some(k => !(k in defaults)) ||
    !["planId", "departmentId", "teamId"].every(k => typeof q[k as keyof Query] === "string" && q[k as keyof Query].length <= 256 && !/[\u0000-\u001f\u007f]/u.test(q[k as keyof Query])) ||
    !["all", ...scopes].includes(q.scope) || !["all", ...statuses].includes(q.status) || typeof q.search !== "string" || q.search.length > 160 || /[\u0000-\u001f\u007f]/u.test(q.search)) {
    throw new ReportError("INVALID_FILTER", "Check the report filters.");
  }
  return { ...q, search: q.search.trim() };
}
export const fmt = (n: number | null) => n === null || !progress(n) ? "Unavailable" : `${Number(n.toFixed(2))}%`;
export const queryString = (q: Query) => new URLSearchParams(Object.entries(validateQuery(q)).filter(([k, v]) => v !== "" && !(["scope", "status"].includes(k) && v === "all"))).toString();
export function summarize(rows: readonly Row[]): Summary {
  const eligible = rows.filter(r => r.status === "active" || r.status === "completed");
  const count = (s: Row["status"]) => rows.filter(r => r.status === s).length;
  const stat = (key: "reportedProgress" | "verifiedProgress") => {
    const values = eligible.flatMap(r => r[key] === null ? [] : [r[key]!]);
    return { average: values.length ? values.reduce((n, v) => n + v, 0) / values.length : null, available: values.length, eligible: eligible.length };
  };
  return { total: rows.length, draft: count("draft"), active: count("active"), completed: count("completed"), cancelled: count("cancelled"), completionRate: eligible.length ? count("completed") / eligible.length * 100 : null,
    reported: stat("reportedProgress"), verified: stat("verifiedProgress"), verificationIncomplete: eligible.filter(r => r.verificationIncomplete === true).length, verificationUnknown: eligible.filter(r => r.verificationIncomplete === null).length };
}
export function matches(r: Row, q: Query): boolean {
  const search = q.search.trim().toLowerCase();
  return (!q.planId || r.planId === q.planId) && (q.scope === "all" || r.scope === q.scope) && (q.status === "all" || r.status === q.status) &&
    (!q.departmentId || r.department?.id === q.departmentId) && (!q.teamId || r.team?.id === q.teamId) && (!search || r.title.toLowerCase().includes(search) || (r.ownerName ?? "").toLowerCase().includes(search));
}
export function groups(rows: Row[], key: "department" | "team"): Group[] {
  return [...new Set(rows.map(r => r[key]?.id ?? null))].map(id => ({ id, title: rows.find(r => (r[key]?.id ?? null) === id)?.[key]?.title ?? "Unassigned / unavailable", summary: summarize(rows.filter(r => (r[key]?.id ?? null) === id)) }));
}
export function makeReport(rows: Row[], query: Query, options: Report["options"], asOf: string, canExport: boolean): Report {
  const matching = rows.filter(r => matches(r, query)).sort((a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
  return { asOf, query: { ...query }, options, summary: summarize(matching), scopes: scopes.map(scope => ({ id: scope, title: scope, summary: summarize(matching.filter(r => r.scope === scope)) })), departments: groups(matching, "department"), teams: groups(matching, "team"), rows: matching, canExport };
}
const validChoice = (v: Choice) => !!v && text(v.id, 256) && text(v.title);
export function validateRows(rows: Row[]) {
  if (!Array.isArray(rows) || rows.length > MAX_REPORT_ROWS) throw new ReportError("INCOMPLETE", "The complete report exceeds the supported population limit. No partial statistics are shown.");
  const allowed = ["id", "title", "planId", "planTitle", "scope", "status", "ownerName", "department", "team", "reportedProgress", "verifiedProgress", "verificationIncomplete", "canViewDetails", "canViewHistory"];
  if (new Set(rows.map(r => r?.id)).size !== rows.length || rows.some(r => !r || Object.keys(r).some(k => !allowed.includes(k)) || !text(r.id, 256) || !text(r.title) || !text(r.planId, 256) || !text(r.planTitle) ||
    !scopes.includes(r.scope) || !statuses.includes(r.status) || !(r.ownerName === null || text(r.ownerName)) || !(r.department === null || validChoice(r.department)) || !(r.team === null || validChoice(r.team)) ||
    !progress(r.reportedProgress) || !progress(r.verifiedProgress) || !(r.verificationIncomplete === null || typeof r.verificationIncomplete === "boolean") || typeof r.canViewDetails !== "boolean" || typeof r.canViewHistory !== "boolean")) bad();
}
// Validate the complete DTO, including off-page rows and every supplied statistic.
// These checks do not replace backend authorization or backend report statistics.
export function assertReport(r: Report, query: Query): Report {
  const q = validateQuery(query);
  if (!r || !r.query || Object.keys(defaults).some(k => r.query[k as keyof Query] !== q[k as keyof Query]) || Object.keys(r.query).length !== 6 ||
    typeof r.asOf !== "string" || !/^\d{4}-\d\d-\d\dT.*Z$/.test(r.asOf) || !Number.isFinite(Date.parse(r.asOf)) || typeof r.canExport !== "boolean" || !r.options ||
    new TextEncoder().encode(JSON.stringify(r)).length > 10 * 1024 * 1024) bad();
  validateRows(r.rows);
  for (const key of ["plans", "departments", "teams"] as const) {
    const values = r.options[key];
    if (!Array.isArray(values) || values.length > MAX_REPORT_ROWS || values.some(v => !validChoice(v) || Object.keys(v).length !== 2) || new Set(values.map(v => v.id)).size !== values.length) bad();
  }
  if (q.planId && !r.options.plans.some(p => p.id === q.planId) || q.departmentId && !r.options.departments.some(p => p.id === q.departmentId) || q.teamId && !r.options.teams.some(p => p.id === q.teamId)) bad();
  if (r.rows.some(row => !matches(row, q) || !r.options.plans.some(p => p.id === row.planId && p.title === row.planTitle) || row.department && !r.options.departments.some(d => d.id === row.department!.id && d.title === row.department!.title) || row.team && !r.options.teams.some(t => t.id === row.team!.id && t.title === row.team!.title))) bad();
  const expected = makeReport(r.rows, q, r.options, r.asOf, r.canExport);
  const equal = (a: unknown, b: unknown): boolean => {
    if (typeof a === "number" && typeof b === "number") return Number.isFinite(a) && Math.abs(a - b) < 1e-9;
    if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return a === b;
    const x = a as Record<string, unknown>, y = b as Record<string, unknown>;
    return Object.keys(x).length === Object.keys(y).length && Object.keys(y).every(k => Object.hasOwn(x, k) && equal(x[k], y[k]));
  };
  if (!equal(r.summary, expected.summary) || !equal(r.scopes, expected.scopes) || !equal(r.departments, expected.departments) || !equal(r.teams, expected.teams)) bad();
  return r;
}
export function csvCell(value: unknown): string {
  let s = value == null ? "" : String(value);
  if (/^[\s\u0000-\u001f\u007f]*[=+\-@]|^[\t\r\n]/u.test(s)) s = "'" + s;
  return '"' + s.replaceAll('"', '""') + '"';
}
export function csvFor(r: Report): string {
  assertReport(r, r.query);
  if (!r.canExport) throw new ReportError("FORBIDDEN", "Report export is unavailable for your current permissions.");
  return "\uFEFF" + [["Report as of UTC", "Plan", "Goal", "Scope", "Owner", "Department", "Team", "Lifecycle", "Reported progress (%)", "Verified progress (%)", "Verification incomplete"],
    ...r.rows.map(v => [r.asOf, v.planTitle, v.title, v.scope, v.ownerName, v.department?.title, v.team?.title, v.status, v.reportedProgress, v.verifiedProgress, v.verificationIncomplete])].map(a => a.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
export function pageRows(rows: Row[], page: number, size = 8): Row[] {
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(size) || size < 1 || size > 100) throw new ReportError("INVALID_FILTER", "Invalid report page.");
  return rows.slice((page - 1) * size, page * size);
}
