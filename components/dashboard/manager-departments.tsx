"use client";

import Link from "next/link";
import { useState } from "react";
import { Field, ResourceState, inputClass } from "@/components/organization/ui";
import { viewCellClass, viewHeadClass, viewTableClass } from "@/components/organization/view-controls";
import { useOrganizationResource } from "@/hooks/use-organization-resource";
import { directoryName, personLabel, referenceId, referenceLabel } from "@/lib/organization-views";
import { getManagedDepartments } from "@/services/organization-views.service";
import type { DepartmentTree, DirectoryPerson } from "@/types/organization-views";

const panel = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";
const memberColumns = ["Employee", "Employee number", "Work email", "Position", "Employment type", "Reports to"];
type MemberRow = { employee: DirectoryPerson; teamId: string };
const memberViews = [
  { id: "all", label: "All members" },
  { id: "tech_lead", label: "Tech leads" },
  { id: "employee", label: "Employees" },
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
  const filterOptions = [
    ...department.teams.map(({ _id, name }) => ({ value: _id, label: name })),
    { value: "unassigned", label: "Unassigned" },
  ];
  const visible = (splitByRole
    ? teamMembers.filter(({ role }) => memberView === "all" || role === memberView)
    : members
  ).filter(({ employee, teamId }) =>
    (!filter || filter === teamId) &&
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
      <select aria-label="Filter by team" className={`${inputClass} ${splitByRole ? "sm:max-w-64" : "sm:max-w-[32%]"}`} value={filter} onChange={(event) => setFilter(event.target.value)}>
        <option value="">All teams</option>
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
          <MemberTable title={title} rows={visible} />
        </section>
      </>
    );
  }

  return (
    <section className={panel} aria-label="Department employees">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Search employees">
          <input type="search" className={inputClass} value={search} onChange={(event) => setSearch(event.target.value)} />
        </Field>
        <Field label="Team">
          <select className={inputClass} value={filter} onChange={(event) => setFilter(event.target.value)}>
            <option value="">All teams</option>
            {department.teams.map((team) => <option key={team._id} value={team._id}>{team.name}</option>)}
            <option value="unassigned">Unassigned</option>
          </select>
        </Field>
      </div>
      <div className="mt-4 grid gap-3 xl:grid-cols-2">
        {visible.map(({ employee, teamId }) => (
          <details key={employee._id} className="rounded-xl border border-slate-200 p-4 text-sm">
            <summary className="cursor-pointer font-semibold">{directoryName(employee)}</summary>
            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
              <dt>Position</dt><dd>{employee.jobTitle || "Unavailable"}</dd>
              <dt>Employment type</dt><dd>{employmentType(employee)}</dd>
              <dt>Team</dt><dd>{department.teams.find((team) => team._id === teamId)?.name ?? "Unassigned"}</dd>
              <dt>Reports to</dt><dd>{personLabel(employee.managerId)}</dd>
              <dt>Employee number</dt><dd>{employee.employeeNumber || "Unavailable"}</dd>
              <dt>Work email</dt><dd className="break-all">{employee.workEmail || "Unavailable"}</dd>
            </dl>
          </details>
        ))}
      </div>
      {!visible.length && <p className="text-sm text-slate-600">No employees match these filters.</p>}
    </section>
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
        <>
          <section className={panel}>
            <h2 className="text-lg font-bold">{selected.department.name}</h2>
            {selected.department.description && <p className="mt-2 text-sm">{selected.department.description}</p>}
            <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
              <div><dt className="text-slate-600">Department head</dt><dd>{personLabel(selected.department.headEmployeeId)}</dd></div>
              <div><dt className="text-slate-600">Employees</dt><dd>{selected.summary.employeeCount}</dd></div>
              <div><dt className="text-slate-600">Teams</dt><dd>{selected.summary.teamCount}</dd></div>
            </dl>
          </section>
          <section className={panel}>
            <h2 className="text-lg font-bold">Teams and team leads</h2>
            {selected.teams.length ? (
              <ul className="mt-2 divide-y divide-slate-100 text-sm">
                {selected.teams.map((team) => (
                  <li key={team._id} className="py-3">
                    <p className="font-semibold">{team.name} · {team.employeeCount} members</p>
                    <p className="text-slate-600">Team lead {personLabel(team.teamLeadEmployeeId)}</p>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-2 text-sm text-slate-600">No teams are assigned to this department.</p>}
          </section>
        </>
      )}
      <MemberDirectory key={selected.department._id} department={selected} splitByRole={view === "members"} />
    </div>
  );
}
