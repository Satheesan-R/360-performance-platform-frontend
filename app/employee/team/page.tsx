import EmployeeTeam from "@/components/organization/employee-team";

export default function Page() {
  return (
    <main className="mx-auto max-w-7xl space-y-5">
      <h1 className="text-3xl font-bold tracking-tight text-slate-950">My Team</h1>
      <EmployeeTeam />
    </main>
  );
}
