import Link from "next/link";
import ManagerReviewOverview from "@/components/dashboard/manager-review-overview";
import ManagerDepartments from "@/components/dashboard/manager-departments";

export default function DashboardPage() {
  return (
    <main className="mx-auto max-w-7xl space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Department Manager Dashboard</h1>
        <p className="mt-2 text-sm text-slate-600">Track your evaluations and review deadlines.</p>
      </div>
      <section className="grid gap-4 sm:grid-cols-2" aria-label="Department overview">
        <ManagerDepartments view="count" />
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="font-semibold">Department performance</h2>
          <p className="mt-2 text-sm text-slate-600">Department results unavailable</p>
          <Link href="/manager/performance-reports" className="mt-3 inline-block text-sm font-semibold text-blue-700 hover:underline">Performance Reports</Link>
        </div>
      </section>
      <ManagerReviewOverview dashboard />
      <nav aria-label="Planning" className="flex flex-wrap gap-4 text-sm font-semibold text-blue-700">
        <Link href="/manager/goals" className="hover:underline">Team Goals</Link>
        <Link href="/manager/development" className="hover:underline">Development Planning</Link>
      </nav>
    </main>
  );
}
