import type { Metadata } from "next";
import ManualCheckInsPreview from "@/components/goals/manual-check-ins-preview";
export const metadata: Metadata = { title: "Manual Check-ins | 360 Performance" };
export default async function Page({ searchParams }: { searchParams: Promise<{ goalId?: string | string[]; krId?: string | string[]; correctsId?: string | string[] }> }) {
  const query = await searchParams;
  // Invalid/repeated context remains unavailable, never selects another KR.
  const value = (key: keyof typeof query) => typeof query[key] === "string" && query[key] ? query[key] as string : query[key] === undefined ? undefined : "invalid-context";
  return <ManualCheckInsPreview selection={{ goalId: value("goalId"), krId: value("krId"), correctsId: value("correctsId") }} />;
}
