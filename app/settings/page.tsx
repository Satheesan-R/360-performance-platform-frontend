import type { Metadata } from "next";
import ProtectedRoute from "@/components/auth/protected-route";
import PersonalSettingsPage from "@/components/settings/personal-settings-page";
export const metadata: Metadata = { title: "Personal Settings | 360 Performance" };
export default async function Page({ searchParams }: { searchParams: Promise<{ section?: string }> }) {
  const { section } = await searchParams;
  return <ProtectedRoute><PersonalSettingsPage initialSection={section === "profile" ? "profile" : section === "account" ? "account" : "general"} /></ProtectedRoute>;
}
