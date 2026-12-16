import Link from "next/link";
import { notFound } from "next/navigation";
import { techLeadPlaceholderSections } from "@/components/dashboard/tech-lead-navigation";

export const dynamicParams = false;

export function generateStaticParams() {
  return techLeadPlaceholderSections.map(({ slug }) => ({ section: slug }));
}

export default async function Page({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  const page = techLeadPlaceholderSections.find(({ slug }) => slug === section);
  if (!page || !("message" in page)) notFound();

  return (
    <main className="mx-auto max-w-7xl">
      <h1 className="text-3xl font-bold tracking-tight">{page.label}</h1>
      <div className="mt-5 rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
        <p>{page.message}</p>
        {section === "evaluations" && (
          <Link href="/tech-lead/assessments" className="mt-3 inline-block font-semibold text-blue-700 hover:underline">Open Performance Reviews</Link>
        )}
      </div>
    </main>
  );
}
