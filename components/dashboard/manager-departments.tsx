"use client";

import Link from "next/link";
import { useState } from "react";
import { Field, ResourceState, inputClass } from "@/components/organization/ui";
import { viewCellClass, viewHeadClass, viewTableClass } from "@/components/organization/view-controls";
import { useOrganizationResource } from "@/hooks/use-organization-resource";
import { visibleHierarchyRows } from "@/lib/organization-hierarchy";
import { directoryName, personLabel, referenceId, referenceLabel } from "@/lib/organization-views";
import { getManagedDepartments } from "@/services/organization-views.service";
import type { DepartmentTree, DirectoryPerson } from "@/types/organization-views";

const panel = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";
const memberColumns = ["Employee", "Employee number", "Work email", "Position", "Employment type", "Reports to"];
const departmentColumns = ["Employee", "Position", "Team", "Reports to", "Employment type"];
type MemberRow = { employee: DirectoryPerson; teamId: string };
const memberViews = [
  { id: "all", label: "All members" },
  { id: "tech_lead", label: "Tech leads" },
  { id: "employee", label: "Employees" },
  { id: "hierarchy", label: "Reporting hierarchy" },
] as const;

function employmentType(employee: DirectoryPerson) {
  return employee.employmentTypeId
    ? referenceLabel(employee.employmentTypeId)
    : employee.employmentTypeName || "Unavailable";
}

function MemberDirectory({ department, splitByRole }: { department: DepartmentTree; splitByRole: boolean }) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [memberView, setMemberView] = useState<(typeof memberViews)[number]["id"]>("all");
  const members: MemberRow[] = [
    ...department.teams.flatMap((team) => team.employees.map((employee) => ({ employee, teamId: team._id }))),
    ...department.unassignedEmployees.map((employee) => ({ employee, teamId: "unassigned" })),
  ];
  const departmentHeadId = referenceId(department.department.headEmployeeId);
  const teamLeadIds = new Set(department.teams.map((team) => referenceId(team.teamLeadEmployeeId)));
  const teamMembers = members
    .filter(({ employee }) => employee._id !== departmentHeadId)
    .map((row) => ({
      ...row,
      role: row.employee.user?.role || (teamLeadIds.has(row.employee._id) ? "tech_lead" : "employee"),
    }))
    .filter(({ role }) => role === "tech_lead" || role === "employee");
  const query = search.trim().toLowerCase();
  const positions = [...new Set(members.flatMap(({ employee }) => {
    const position = employee.jobTitle?.trim();
    return position ? [position] : [];
  }))].sort((first, second) => first.localeCompare(second));
  const filterOptions = splitByRole
    ? [...department.teams.map(({ _id, name }) => ({ value: _id, label: name })), { value: "unassigned", label: "Unassigned" }]
    : positions.map((position) => ({ value: position, label: position }));
  const visible = (splitByRole
    ? teamMembers.filter(({ role }) => memberView === "all" || role === memberView)
    : members
  ).filter(({ employee, teamId }) =>
    (!filter || filter === (splitByRole ? teamId : employee.jobTitle?.trim())) &&
    [directoryName(employee), employee.jobTitle, employee.workEmail, employee.employeeNumber]
      .some((value) => value?.toLowerCase().includes(query)),
  );
  const searchLabel = splitByRole ? "Search team members" : "Search employees";
  const filters = (
    <div className="flex flex-col gap-3 sm:flex-row sm:justify-between">
      <div className={`relative w-full ${splitByRole ? "sm:max-w-md" : "sm:max-w-[50%]"}`}>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500">
          <circle cx="11" cy="11" r="7" />
          <path d="m16 16 4 4" />
        </svg>
        <input type="search" aria-label={searchLabel} placeholder={searchLabel} className={`${inputClass} pl-9`} value={search} onChange={(event) => setSearch(event.target.value)} />
      </div>
      <select aria-label={splitByRole ? "Filter by team" : "Filter by position"} className={`${inputClass} ${splitByRole ? "sm:max-w-64" : "sm:max-w-[32%]"}`} value={filter} onChange={(event) => setFilter(event.target.value)}>
        <option value="">{splitByRole ? "All teams" : "All positions"}</option>
        {filterOptions.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
      </select>
    </div>
  );

  if (splitByRole) {
    const title = memberViews.find(({ id }) => id === memberView)?.label ?? "All members";
    const techLeadCount = teamMembers.filter(({ role }) => role === "tech_lead").length;
    const summary = [
      { label: "Total members", value: teamMembers.length, tone: "bg-blue-50 text-blue-700" },
      { label: "Tech leads", value: techLeadCount, tone: "bg-violet-50 text-violet-700" },
      { label: "Employees", value: teamMembers.length - techLeadCount, tone: "bg-emerald-50 text-emerald-700" },
      { label: "Teams", value: department.summary.teamCount, tone: "bg-amber-50 text-amber-700" },
    ];
    return (
      <>
        <section aria-label="Department team summary">
          <dl className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {summary.map(({ label, value, tone }) => (
              <div key={label} className={panel}>
                <dt className={`mb-4 inline-flex rounded-lg px-2.5 py-1 text-xs font-bold ${tone}`}>{label}</dt>
                <dd className="text-3xl font-bold tabular-nums text-slate-900">{value.toLocaleString()}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section className={panel} aria-label="Team member directory">
          <div className="flex flex-wrap gap-x-4 border-b border-slate-200" role="group" aria-label="Member type">
            {memberViews.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                aria-pressed={memberView === id}
                onClick={() => setMemberView(id)}
                className={`-mb-px border-b-2 px-3 pb-3 pt-1 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-blue-600 ${memberView === id ? "border-blue-600 text-blue-700" : "border-transparent text-slate-700 hover:text-blue-700"}`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="mt-5">{filters}</div>
          {memberView === "hierarchy" ? (
            <DepartmentReportingHierarchy members={members} search={search} team={filter} />
          ) : <MemberTable title={title} rows={visible} />}
        </section>
      </>
    );
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm" aria-labelledby="department-employees">
      <div className="space-y-4 p-5 sm:px-6">
        <h2 id="department-employees" className="text-xl font-bold tracking-tight text-slate-950">Department employees</h2>
        {filters}
      </div>
      <DepartmentEmployeeTable rows={visible} teams={department.teams} />
    </section>
  );
}

function DepartmentReportingHierarchy({ members, search, team }: {
  members: MemberRow[];
  search: string;
  team: string;
}) {
  const employees = members.map(({ employee, teamId }) => ({
    _id: employee._id,
    fullName: directoryName(employee),
    designation: employee.jobTitle,
    employeeNumber: employee.employeeNumber,
    teamId,
    reportingManagerId: referenceId(employee.managerId) || null,
    reportingManagerName: personLabel(employee.managerId),
  }));
  const names = new Map(employees.map(({ _id, fullName }) => [_id, fullName]));
  const rows = visibleHierarchyRows(employees, { search, department: "", team });
  if (!rows.length) return <p className="mt-5 text-sm text-slate-600">No reporting relationships match these filters.</p>;

  return (
    <ol className="mt-5 space-y-2" aria-label="Department reporting hierarchy">
      {rows.map(({ employee, depth, contextOnly }) => (
        <li key={employee._id} className="flex items-stretch">
          {depth > 0 && (
            <span aria-hidden="true" className="shrink-0 border-b border-l border-slate-300 self-start h-6" style={{ width: Math.min(depth, 5) * 16 }} />
          )}
          <div className={`min-w-0 flex-1 rounded-xl border px-4 py-3 ${depth ? "border-slate-200 bg-white" : "border-blue-100 bg-blue-50/60"}`}>
            <p className="font-semibold text-slate-950">{employee.fullName}</p>
            {employee.designation && <p className="mt-1 text-sm text-slate-600">{employee.designation}</p>}
            {employee.reportingManagerId && (
              <p className="mt-1 text-sm text-slate-600">Reports to {names.get(employee.reportingManagerId) ?? employee.reportingManagerName}</p>
            )}
            {contextOnly && <p className="mt-1 text-xs font-medium text-blue-700">Shown as reporting manager</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}

function DepartmentEmployeeTable({ rows, teams }: { rows: MemberRow[]; teams: DepartmentTree["teams"] }) {
  const teamNames = new Map(teams.map(({ _id, name }) => [_id, name]));
  return (
    <div className="overflow-x-auto border-t border-slate-200" tabIndex={0} role="region" aria-labelledby="department-employees">
      <table className={viewTableClass}>
        <thead className={`${viewHeadClass} border-b border-slate-200 bg-slate-50/60`}>
          <tr>
            {departmentColumns.map((column) => (
              <th key={column} scope="col" className="whitespace-nowrap px-6 py-3">{column}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {rows.map(({ employee, teamId }) => {
            const name = directoryName(employee);
            const initials = name.split(/\s+/).slice(0, 2).map((word) => word.charAt(0)).join("").toUpperCase();
            const type = employmentType(employee);
            return (
              <tr key={employee._id}>
                <th scope="row" className="px-6 py-3 font-semibold text-slate-950">
                  <div className="flex items-center gap-3">
                    <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-blue-100 font-bold text-blue-700">{initials}</span>
                    <span>
                      {name}
                      {employee.workEmail && <span className="block break-all font-normal text-slate-600">{employee.workEmail}</span>}
                    </span>
                  </div>
                </th>
                <td className={viewCellClass}>{employee.jobTitle || "Unavailable"}</td>
                <td className={viewCellClass}>{teamNames.get(teamId) ?? "Unassigned"}</td>
                <td className={viewCellClass}>{personLabel(employee.managerId)}</td>
                <td className={viewCellClass}>
                  <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${type.toLowerCase() === "probationary" ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-700"}`}>{type}</span>
                </td>
              </tr>
            );
          })}
          {!rows.length && <tr><td colSpan={departmentColumns.length} className={viewCellClass}>No employees match these filters.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function MemberTable({ title, rows }: { title: string; rows: MemberRow[] }) {
  return (
    <div className="mt-5">
      <div className="overflow-x-auto rounded-xl border border-slate-200" tabIndex={0} role="region" aria-label={title}>
        <table className={viewTableClass}>
          <thead className={viewHeadClass}>
            <tr>
              {memberColumns.map((column) => (
                <th key={column} scope="col" className="whitespace-nowrap px-5 py-3">{column}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {rows.map(({ employee }) => (
              <tr key={employee._id}>
                <th scope="row" className="px-5 py-4 font-semibold text-slate-900">{directoryName(employee)}</th>
                <td className={viewCellClass}>{employee.employeeNumber || "Unavailable"}</td>
                <td className={viewCellClass}>{employee.workEmail || "Unavailable"}</td>
                <td className={viewCellClass}>{employee.jobTitle || "Unavailable"}</td>
                <td className={viewCellClass}>{employmentType(employee)}</td>
                <td className={viewCellClass}>{personLabel(employee.managerId)}</td>
              </tr>
            ))}
            {!rows.length && (
              <tr><td colSpan={memberColumns.length} className={viewCellClass}>No matching records.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function ManagerDepartments({ view }: { view: "count" | "department" | "members" }) {
  const { data, loading, error, reload } = useOrganizationResource(getManagedDepartments);
  const [selectedId, setSelectedId] = useState("");
  const selected = data?.find(({ department }) => department._id === selectedId) ?? data?.[0];

  if (view === "count") {
    return (
      <section className={panel}>
        <h2 className="font-semibold">Total department employees</h2>
        <p className="mt-2 text-sm text-slate-600" role="status">
          {loading ? "Loading employee count…" : error ? "Employee count unavailable" : data?.reduce((total, tree) => total + tree.summary.employeeCount, 0)}
        </p>
        <Link href="/manager/department" className="mt-3 inline-block text-sm font-semibold text-blue-700 hover:underline">My Department</Link>
      </section>
    );
  }

  if (loading || error) return <ResourceState loading={loading} error={error} retry={reload} />;
  if (!selected) return <p className={panel}>You are not listed as the head of an active department.</p>;

  return (
    <div className="space-y-4">
      {data && data.length > 1 && (
        <Field label="Department">
          <select className={inputClass} value={selected.department._id} onChange={(event) => setSelectedId(event.target.value)}>
            {data.map(({ department }) => <option key={department._id} value={department._id}>{department.name}</option>)}
          </select>
        </Field>
      )}
      {view === "department" && (
        <section className={`${panel} sm:px-6`}>
          <h2 className="text-xl font-bold tracking-tight text-slate-950">{selected.department.name}</h2>
          {selected.department.description && <p className="mt-1 text-slate-600">{selected.department.description}</p>}
          <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-3 sm:gap-0 sm:divide-x sm:divide-slate-200">
            <div className="sm:pr-5"><dt className="text-slate-600">Department head</dt><dd className="mt-1 text-base font-bold text-slate-950">{personLabel(selected.department.headEmployeeId)}</dd></div>
            <div className="sm:px-5"><dt className="text-slate-600">Employees</dt><dd className="mt-1 text-base font-bold tabular-nums text-slate-950">{selected.summary.employeeCount.toLocaleString()}</dd></div>
            <div className="sm:pl-5"><dt className="text-slate-600">Teams</dt><dd className="mt-1 text-base font-bold tabular-nums text-slate-950">{selected.summary.teamCount.toLocaleString()}</dd></div>
          </dl>
        </section>
      )}
      <MemberDirectory key={selected.department._id} department={selected} splitByRole={view === "members"} />
    </div>
  );
}
