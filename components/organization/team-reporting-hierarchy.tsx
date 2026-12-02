import { visibleHierarchyRows } from "@/lib/organization-hierarchy";
import { directoryName, personLabel, referenceId } from "@/lib/organization-views";
import type { DirectoryPerson } from "@/types/organization-views";

export default function TeamReportingHierarchy({ members, search = "", team = "", matchingIds, currentEmployeeId }: {
  members: { employee: DirectoryPerson; teamId: string }[];
  search?: string;
  team?: string;
  matchingIds?: ReadonlySet<string>;
  currentEmployeeId?: string;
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
  const rows = visibleHierarchyRows(employees, { search, department: "", team, matchingIds });
  if (!rows.length) return <p className="mt-5 text-sm text-slate-600">No reporting relationships match these filters.</p>;

  return (
    <ol className="mt-5 space-y-2" aria-label="Reporting hierarchy">
      {rows.map(({ employee, depth, contextOnly }) => (
        <li key={employee._id} className="flex items-stretch">
          {depth > 0 && (
            <span aria-hidden="true" className="shrink-0 border-b border-l border-slate-300 self-start h-6" style={{ width: Math.min(depth, 5) * 16 }} />
          )}
          <div className={`min-w-0 flex-1 rounded-xl border px-4 py-3 ${depth ? "border-slate-200 bg-white" : "border-blue-100 bg-blue-50/60"}`}>
            <p className="font-semibold text-slate-950">
              {employee.fullName}
              {employee._id === currentEmployeeId && <span className="ml-2 text-xs font-medium text-blue-700">You</span>}
            </p>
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
