import type { Metadata } from "next";
import AggregationConfigurationPreview from "@/components/goals/aggregation-configuration-preview";
export const metadata: Metadata = { title: "Configure Aggregation | 360 Performance" };
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ from?: string | string[] }> }) { const { id } = await params, query = await searchParams; return <AggregationConfigurationPreview id={id} role="employee" from={typeof query.from === "string" ? query.from : undefined} />; }
