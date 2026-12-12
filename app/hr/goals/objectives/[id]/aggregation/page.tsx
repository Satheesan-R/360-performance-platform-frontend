import type { Metadata } from "next";
import AggregationConfigurationPreview from "@/components/goals/aggregation-configuration-preview";
export const metadata: Metadata = { title: "Configure Aggregation | 360 Performance" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; return <AggregationConfigurationPreview id={id} />; }
