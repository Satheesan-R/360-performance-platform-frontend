"use client";

import { useOrganizationResource } from "@/hooks/use-organization-resource";
import { hierarchyRows } from "@/lib/organization-hierarchy";
import { directoryName, personLabel, referenceId, referenceLabel } from "@/lib/organization-views";
import { getEmployeeTeam } from "@/services/organization-views.service";
import { ResourceState } from "./ui";

const panel = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";

export default function EmployeeTeam() {
  const { data, loading, error, reload } = useOrganizationResource(getEmployeeTeam);
  if (loading) return <p role="status" className={`${panel} text-sm text-slate-600`}>Loading team details…</p>;
  if (error) return <ResourceState loading={false} error={error} retry={reload} />;
  if (!data?.self) return <p className={`${panel} text-sm text-slate-600`}>Your account does not have a linked employee profile.</p>;

  const { self, team, members } = data;
  const rows = hierarchyRows(members.map((member) => ({
    _id: member._id,
    fullName: directoryName(member),
    designation: member.jobTitle,
    reportingManagerId: referenceId(member.managerId) || null,
    reportingManagerName: personLabel(member.managerId),
  })));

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
        <section className={panel} aria-labelledby="employee-team-hierarchy">
          <h2 id="employee-team-hierarchy" className="text-xl font-bold text-slate-950">Reporting hierarchy</h2>
          {rows.length ? (
            <ol className="mt-4 space-y-2">
              {rows.map(({ employee, depth }) => (
                <li key={employee._id} className="flex items-start">
                  {depth > 0 && (
                    <span aria-hidden="true" className="h-6 shrink-0 border-b border-l border-slate-300" style={{ width: Math.min(depth, 5) * 16 }} />
                  )}
                  <div className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                    <p className="font-semibold text-slate-950">{employee.fullName}{employee._id === self._id && <span className="ml-2 text-xs font-medium text-blue-700">You</span>}</p>
                    {employee.designation && <p className="mt-1 text-sm text-slate-600">{employee.designation}</p>}
                    <p className="mt-1 text-sm text-slate-600">Reports to {employee.reportingManagerId ? employee.reportingManagerName : "no assigned manager"}</p>
                  </div>
                </li>
              ))}
            </ol>
          ) : <p className="mt-3 text-sm text-slate-600">No team members are available.</p>}
        </section>
      )}
    </>
  );
}
