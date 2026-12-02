import { notFound } from "next/navigation";
import { managerUpcomingSections } from "@/components/dashboard/manager-navigation";

export const dynamicParams = false;

export function generateStaticParams() {
  return managerUpcomingSections.map(({ slug }) => ({ section: slug }));
}

export default async function Page({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  const page = managerUpcomingSections.find(({ slug }) => slug === section);
  if (!page) notFound();

  return (
    <main className="mx-auto max-w-7xl">
      <h1 className="text-3xl font-bold tracking-tight text-slate-950">{page.label}</h1>
      <p className="mt-3 text-sm text-slate-600">{page.description}</p>
    </main>
  );
}
