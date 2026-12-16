"use client";

import { useState } from "react";
import { useOrganizationResource } from "@/hooks/use-organization-resource";
import { directoryName, personLabel, referenceId, referenceLabel } from "@/lib/organization-views";
import { getEmployeeTeam } from "@/services/organization-views.service";
import TeamReportingHierarchy from "./team-reporting-hierarchy";
import { ResourceState, inputClass } from "./ui";
import { viewCellClass, viewHeadClass, viewTableClass } from "./view-controls";

const panel = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";
const views = [
  { id: "peers", label: "Peers" },
  { id: "lead", label: "Tech Lead" },
  { id: "manager", label: "Department Manager" },
  { id: "hierarchy", label: "Reporting Hierarchy" },
] as const;

export default function EmployeeTeam() {
  const { data, loading, error, reload } = useOrganizationResource(getEmployeeTeam);
  const [view, setView] = useState<(typeof views)[number]["id"]>("peers");
  const [search, setSearch] = useState("");

  if (loading || error) return <ResourceState loading={loading} error={error} retry={reload} />;
  if (!data?.self) return <p className={panel}>Your account does not have a linked employee profile.</p>;

  const { self, team, members } = data;
  const { techLead, departmentManager } = data;
  const people = new Map(members.map((member) => [member._id, member]));
  for (const leader of [techLead, departmentManager]) {
    if (leader) people.set(leader._id, { ...people.get(leader._id), ...leader });
  }

  const peers = members.filter(({ _id, user }) =>
    _id !== self._id && _id !== techLead?._id && _id !== departmentManager?._id &&
    (!user?.role || user.role === "employee"),
  );
  const selected = view === "lead" ? [techLead] : view === "manager" ? [departmentManager] : peers;
  const query = search.trim().toLowerCase();
  const visible = selected.filter((person) => person != null).filter((person) =>
    [directoryName(person), person.jobTitle].some((value) => value?.toLowerCase().includes(query)),
  );
  const title = views.find(({ id }) => id === view)?.label;

  return (
    <>
      <section className={panel} aria-labelledby="employee-team-overview">
        <h2 id="employee-team-overview" className="text-xl font-bold text-slate-950">{team?.name || "No active team assigned"}</h2>
        {team && <p className="mt-1 text-sm text-slate-600">{referenceLabel(team.departmentId)}</p>}
        <dl className="mt-4 border-t border-slate-200 pt-4 text-sm">
          <dt className="text-slate-600">Your reporting manager</dt>
          <dd className="mt-1 font-semibold text-slate-950">{personLabel(self.managerId)}</dd>
        </dl>
      </section>

      {team && (
        <section className={panel} aria-label="Team directory">
          <div className="flex flex-wrap gap-x-4 border-b border-slate-200" role="group" aria-label="Team view">
            {views.map(({ id, label }) => (
              <button key={id} type="button" aria-pressed={view === id} onClick={() => { setView(id); setSearch(""); }}
                className={`-mb-px border-b-2 px-3 pb-3 pt-1 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-blue-600 ${view === id ? "border-blue-600 text-blue-700" : "border-transparent text-slate-700 hover:text-blue-700"}`}>
                {label}
              </button>
            ))}
          </div>

          <input type="search" aria-label="Search team members" placeholder="Search team members"
            className={`${inputClass} mt-5 sm:max-w-md`} value={search} onChange={(event) => setSearch(event.target.value)} />

          {view === "hierarchy" ? (
            <TeamReportingHierarchy
              members={Array.from(people.values(), (employee) => ({ employee, teamId: team._id }))}
              search={search}
              currentEmployeeId={self._id}
            />
          ) : visible.length ? (
            <div className="mt-5 overflow-x-auto rounded-xl border border-slate-200" role="region" aria-label={title} tabIndex={0}>
              <table className={viewTableClass}>
                <thead className={viewHeadClass}>
                  <tr>{["Employee", "Position", "Reports to"].map((column) => (
                    <th key={column} scope="col" className="whitespace-nowrap px-5 py-3">{column}</th>
                  ))}</tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {visible.map((person) => (
                    <tr key={person._id}>
                      <th scope="row" className="px-5 py-3 font-semibold text-slate-950">{directoryName(person)}</th>
                      <td className={viewCellClass}>{person.jobTitle || "Unavailable"}</td>
                      <td className={viewCellClass}>{personLabel(people.get(referenceId(person.managerId)) ?? person.managerId)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="mt-5 text-sm text-slate-600">
              {query ? "No team members match your search." : view === "peers" ? "No peers are listed for this team." : `${title} information is unavailable.`}
            </p>
          )}
        </section>
      )}
    </>
  );
}
