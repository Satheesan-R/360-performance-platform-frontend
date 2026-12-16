import Link from "next/link";
import TechLeadMemberProfile from "@/components/organization/tech-lead-member-profile";

export default async function Page({ params }: { params: Promise<{ employeeId: string }> }) {
  const { employeeId } = await params;
  return (
    <main className="mx-auto max-w-5xl space-y-5">
      <Link href="/tech-lead/team" className="inline-block text-sm font-semibold text-blue-700 hover:underline">Back to My Team</Link>
      <TechLeadMemberProfile employeeId={employeeId} />
    </main>
  );
}
