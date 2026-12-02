import { notFound } from "next/navigation";
import { managerUpcomingSections } from "@/components/dashboard/manager-navigation";
import ManagerReviewOverview from "@/components/dashboard/manager-review-overview";
import ManagerDepartments from "@/components/dashboard/manager-departments";

const dataSections: Record<string, string[]> = {
  "performance-reports": ["Department performance summary", "Employee performance comparison", "Competency and KPI summaries", "Review cycle reports"],
};

export const dynamicParams = false;

export function generateStaticParams() {
  return managerUpcomingSections.map(({ slug }) => ({ section: slug }));
}

export default async function Page({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  const page = managerUpcomingSections.find(({ slug }) => slug === section);
  if (!page) notFound();
  const panels = dataSections[section];

  return (
    <main className="mx-auto max-w-7xl space-y-5">
      <h1 className="text-3xl font-bold tracking-tight text-slate-950">{page.label}</h1>
      {section === "department" && <ManagerDepartments view="department" />}
      {section === "team-members" && <ManagerDepartments view="members" />}
      {section === "review-progress" && <ManagerReviewOverview />}
      {panels && (
        <>
          <p className="text-sm text-slate-600">Department data is unavailable for the Department Manager role.</p>
          <div className="grid gap-4 md:grid-cols-2">
            {panels.map((title) => (
              <section key={title} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="font-semibold text-slate-950">{title}</h2>
                <p className="mt-2 text-sm text-slate-600">Data unavailable</p>
              </section>
            ))}
          </div>
        </>
      )}
      {section === "notifications" && <p className="text-sm text-slate-600">{page.description}</p>}
    </main>
  );
}
