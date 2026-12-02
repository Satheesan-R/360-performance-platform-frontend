"use client";

import Link from "next/link";
import { useState } from "react";
import { Field, ResourceState, inputClass } from "@/components/organization/ui";
import { useOrganizationResource } from "@/hooks/use-organization-resource";
import { directoryName, personLabel, referenceLabel } from "@/lib/organization-views";
import { getManagedDepartments } from "@/services/organization-views.service";
import type { DepartmentTree, DirectoryPerson } from "@/types/organization-views";

const panel = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";

function MemberDirectory({ department }: { department: DepartmentTree }) {
  const [search, setSearch] = useState("");
  const [teamFilter, setTeamFilter] = useState("");
  const members = [
    ...department.teams.flatMap((team) => team.employees.map((employee) => ({ employee, teamId: team._id, teamName: team.name }))),
    ...department.unassignedEmployees.map((employee) => ({ employee, teamId: "unassigned", teamName: "Unassigned" })),
  ];
  const visible = members.filter(({ employee, teamId }) =>
    (!teamFilter || teamId === teamFilter) &&
    [directoryName(employee), employee.jobTitle, employee.workEmail, employee.employeeNumber]
      .some((value) => value?.toLowerCase().includes(search.trim().toLowerCase())),
  );

  function employmentType(employee: DirectoryPerson) {
    return employee.employmentTypeId ? referenceLabel(employee.employmentTypeId) : employee.employmentTypeName || "Unavailable";
  }

  return (
    <section className={panel} aria-label="Department employees">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Search employees">
          <input type="search" className={inputClass} value={search} onChange={(event) => setSearch(event.target.value)} />
        </Field>
        <Field label="Team">
          <select className={inputClass} value={teamFilter} onChange={(event) => setTeamFilter(event.target.value)}>
            <option value="">All teams</option>
            {department.teams.map((team) => <option key={team._id} value={team._id}>{team.name}</option>)}
            <option value="unassigned">Unassigned</option>
          </select>
        </Field>
      </div>
      <div className="mt-4 grid gap-3 xl:grid-cols-2">
        {visible.map(({ employee, teamName }) => (
          <details key={employee._id} className="rounded-xl border border-slate-200 p-4 text-sm">
            <summary className="cursor-pointer font-semibold">{directoryName(employee)}</summary>
            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
              <dt>Position</dt><dd>{employee.jobTitle || "Unavailable"}</dd>
              <dt>Employment type</dt><dd>{employmentType(employee)}</dd>
              <dt>Team</dt><dd>{teamName}</dd>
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
      <MemberDirectory key={selected.department._id} department={selected} />
    </div>
  );
}
