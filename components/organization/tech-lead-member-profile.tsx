"use client";

import { useOrganizationResource } from "@/hooks/use-organization-resource";
import { directoryName, personLabel, referenceLabel } from "@/lib/organization-views";
import { getManagedTeams } from "@/services/organization-views.service";
import { ResourceState } from "./ui";

const panel = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6";

export default function TechLeadMemberProfile({ employeeId }: { employeeId: string }) {
  const { data, loading, error, reload } = useOrganizationResource(getManagedTeams);

  if (loading) return <p role="status" className={`${panel} text-sm text-slate-600`}>Loading employee profile…</p>;
  if (error) return <ResourceState loading={false} error={error} retry={reload} />;

  const assignment = data?.find(({ employees }) => employees.some(({ _id }) => _id === employeeId));
  const employee = assignment?.employees.find(({ _id }) => _id === employeeId);
  if (!assignment || !employee) {
    return <p className={`${panel} text-sm text-slate-600`}>This employee profile is unavailable in your teams.</p>;
  }

  const { team } = assignment;
  const name = directoryName(employee);
  const initials = name.split(/\s+/).slice(0, 2).map((word) => word.charAt(0)).join("").toUpperCase();
  const details = [
    { label: "Employee number", value: employee.employeeNumber || "Unavailable" },
    { label: "Work email", value: employee.workEmail || "Unavailable" },
    { label: "Position", value: employee.jobTitle || "Unavailable" },
    { label: "Employment type", value: employee.employmentTypeId ? referenceLabel(employee.employmentTypeId) : employee.employmentTypeName || "Unavailable" },
    { label: "Department", value: referenceLabel(team.departmentId) },
    { label: "Team", value: team.name },
    { label: "Reports to", value: personLabel(employee.managerId) },
  ];

  return (
    <>
      <header className={`${panel} flex items-center gap-4`}>
        <span aria-hidden="true" className="grid size-14 shrink-0 place-items-center rounded-full bg-blue-100 text-lg font-bold text-blue-700">{initials}</span>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">{name}</h1>
          {employee.jobTitle && <p className="mt-1 text-sm text-slate-600">{employee.jobTitle}</p>}
        </div>
      </header>
      <section className={panel} aria-labelledby="tech-lead-employee-details">
        <h2 id="tech-lead-employee-details" className="text-xl font-bold text-slate-950">Employee details</h2>
        <dl className="mt-4 grid gap-4 sm:grid-cols-2">
          {details.map(({ label, value }) => (
            <div key={label} className="rounded-xl bg-slate-50 p-4">
              <dt className="text-sm text-slate-600">{label}</dt>
              <dd className="mt-1 break-words font-semibold text-slate-950">{value}</dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
}
