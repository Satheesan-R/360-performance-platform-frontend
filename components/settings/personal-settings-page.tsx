"use client";

import HrShell from "@/components/layout/hr-shell";
import { usePersonalPreferences } from "./personal-preferences-provider";
import PersonalSettings from "./personal-settings";

export default function PersonalSettingsPage({
  initialSection,
}: {
  initialSection: "general" | "profile" | "account";
}) {
  const { user } = usePersonalPreferences();
  const settings = <PersonalSettings initialSection={initialSection} />;

  return user?.role === "hr" ? <HrShell>{settings}</HrShell> : settings;
}
