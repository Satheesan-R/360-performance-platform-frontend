import AssignedReviews from "@/components/review-cycles/assigned-reviews";
import Link from "next/link";

export default async function Page({ searchParams }: { searchParams: Promise<{ cycleId?: string | string[] }> }) {
  const { cycleId } = await searchParams;
  const initialCycleId = typeof cycleId === "string" && /^[a-f0-9]{24}$/i.test(cycleId) ? cycleId : "";
  return (
    <main className="mx-auto max-w-7xl">
      <Link href="/manager/review-progress" className="mb-4 inline-block text-sm font-semibold text-blue-700 hover:underline">View review progress</Link>
      <AssignedReviews key={initialCycleId} title="Performance Reviews" initialCycleId={initialCycleId} fullWidth />
    </main>
  );
}
