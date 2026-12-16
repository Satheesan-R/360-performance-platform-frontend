"use client";

import Link from "next/link";
import { useState } from "react";
import { useOrganizationResource } from "@/hooks/use-organization-resource";
import { directoryName, personLabel, referenceId, referenceLabel } from "@/lib/organization-views";
import { getManagedTeams } from "@/services/organization-views.service";
import { getSelfProfile } from "@/services/personal-settings.service";
import type { ManagedTeam } from "@/types/organization-views";
import { Field, ResourceState, inputClass } from "./ui";
import TeamReportingHierarchy from "./team-reporting-hierarchy";
import { viewCellClass, viewHeadClass, viewTableClass } from "./view-controls";

const panel = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";
const columns = ["Employee", "Position", "Employment type", "Reports to", "Profile"];
const views = [
  { id: "all", label: "All members" },
  { id: "employees", label: "Employees" },
  { id: "hierarchy", label: "Reporting hierarchy" },
] as const;

function TeamDirectory({ team, employees, reportingManager }: ManagedTeam & { reportingManager: string }) {
  const [search, setSearch] = useState("");
  const [position, setPosition] = useState("");
  const [view, setView] = useState<(typeof views)[number]["id"]>("all");
  const leadId = referenceId(team.teamLeadEmployeeId);
  const directory = view === "employees"
    ? employees.filter(({ _id, user }) => _id !== leadId && (!user?.role || user.role === "employee"))
    : employees;
  const positions = [...new Set(employees.map(({ jobTitle }) => jobTitle?.trim()).filter(Boolean))].sort();
  const query = search.trim().toLowerCase();
  const visible = directory.filter((employee) =>
    (!position || employee.jobTitle?.trim() === position) &&
    [directoryName(employee), employee.jobTitle, employee.workEmail, employee.employeeNumber]
      .some((value) => value?.toLowerCase().includes(query)),
  );
  const stats = [
    { label: "Team members", value: employees.length, tone: "bg-blue-50 text-blue-700" },
    { label: "Job positions", value: positions.length, tone: "bg-violet-50 text-violet-700" },
    { label: "Members with a reporting manager", value: employees.filter(({ managerId }) => managerId).length, tone: "bg-emerald-50 text-emerald-700" },
  ];

  return (
    <>
      <section className={panel}>
        <h2 className="text-xl font-bold text-slate-950">{team.name}</h2>
        <p className="mt-1 text-sm text-slate-600">{referenceLabel(team.departmentId)}</p>
        {team.description && <p className="mt-2 text-sm text-slate-600">{team.description}</p>}
        <dl className="mt-4 border-t border-slate-200 pt-4 text-sm">
          <dt className="text-slate-600">Your reporting manager</dt>
          <dd className="mt-1 font-semibold text-slate-950">{reportingManager}</dd>
        </dl>
      </section>
      <dl className="grid gap-4 sm:grid-cols-3" aria-label="Team summary">
        {stats.map(({ label, value, tone }) => (
          <div key={label} className={panel}>
            <dt className={`mb-3 inline-flex rounded-lg px-2.5 py-1 text-xs font-bold ${tone}`}>{label}</dt>
            <dd className="text-3xl font-bold tabular-nums text-slate-950">{value.toLocaleString()}</dd>
          </div>
        ))}
      </dl>
      <section className={panel} aria-labelledby="tech-lead-roster">
        <h2 id="tech-lead-roster" className="text-xl font-bold text-slate-950">Team members</h2>
        <div className="mt-4 flex flex-wrap gap-x-4 border-b border-slate-200" role="group" aria-label="Team member view">
          {views.map(({ id, label }) => (
            <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}
              className={`-mb-px border-b-2 px-3 pb-3 pt-1 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-blue-600 ${view === id ? "border-blue-600 text-blue-700" : "border-transparent text-slate-700 hover:text-blue-700"}`}>
              {label}
            </button>
          ))}
        </div>
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:justify-between">
          <input type="search" aria-label="Search team members" placeholder="Search team members" className={`${inputClass} sm:max-w-md`} value={search} onChange={(event) => setSearch(event.target.value)} />
          <select aria-label="Filter by position" className={`${inputClass} sm:max-w-64`} value={position} onChange={(event) => setPosition(event.target.value)}>
            <option value="">All positions</option>
            {positions.map((title) => <option key={title} value={title}>{title}</option>)}
          </select>
        </div>
        {view === "hierarchy" ? (
          <TeamReportingHierarchy
            members={employees.map((employee) => ({ employee, teamId: team._id }))}
            matchingIds={new Set(visible.map(({ _id }) => _id))}
          />
        ) : (
          <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200" role="region" aria-labelledby="tech-lead-roster" tabIndex={0}>
            <table className={viewTableClass}>
              <thead className="bg-slate-50">
                <tr>{columns.map((column) => <th key={column} scope="col" className={viewHeadClass}>{column}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {visible.map((employee) => {
                  const name = directoryName(employee);
                  return (
                    <tr key={employee._id}>
                      <th scope="row" className="px-5 py-4 font-semibold text-slate-950">
                        {name}
                        {employee.workEmail && <span className="block font-normal text-slate-600">{employee.workEmail}</span>}
                      </th>
                      <td className={viewCellClass}>{employee.jobTitle || "Unavailable"}</td>
                      <td className={viewCellClass}>{employee.employmentTypeId ? referenceLabel(employee.employmentTypeId) : employee.employmentTypeName || "Unavailable"}</td>
                      <td className={viewCellClass}>{personLabel(employee.managerId)}</td>
                      <td className={viewCellClass}>
                        <Link href={`/tech-lead/team/members/${encodeURIComponent(employee._id)}`} aria-label={`View profile for ${name}`} className="whitespace-nowrap font-semibold text-blue-700 hover:underline">
                          View profile
                        </Link>
                      </td>
                    </tr>
                  );
                })}
                {!visible.length && <tr><td colSpan={columns.length} className={viewCellClass}>{employees.length ? "No team members match these filters." : "No employees are assigned to this team."}</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

export default function TechLeadTeam() {
  const { data, loading, error, reload } = useOrganizationResource(getManagedTeams);
  const profile = useOrganizationResource(getSelfProfile);
  const [selectedId, setSelectedId] = useState("");
  const selected = data?.find(({ team }) => team._id === selectedId) ?? data?.[0];

  if (loading || error) return <div className="mt-5"><ResourceState loading={loading} error={error} retry={reload} /></div>;
  if (!selected) return <p className={`mt-5 text-sm text-slate-600 ${panel}`}>You are not listed as the lead of an active team.</p>;
  const lead = selected.employees.find(({ _id }) => _id === referenceId(selected.team.teamLeadEmployeeId));
  const reportingManager = profile.data?.employee?.reportingManager?.trim()
    || (lead?.managerId ? personLabel(lead.managerId) : undefined)
    || (profile.loading ? "Loading…" : profile.data?.employee ? "Unassigned" : "Unavailable");

  return (
    <div className="mt-5 space-y-5">
      {data && data.length > 1 && (
        <Field label="Team">
          <select className={inputClass} value={selected.team._id} onChange={(event) => setSelectedId(event.target.value)}>
            {data.map(({ team }) => <option key={team._id} value={team._id}>{team.name}</option>)}
          </select>
        </Field>
      )}
      <TeamDirectory key={selected.team._id} {...selected} reportingManager={reportingManager} />
    </div>
  );
}
