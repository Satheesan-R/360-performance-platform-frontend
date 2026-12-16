"use client";

import { useEffect, useState } from "react";
import { getCurrentUser, getToken } from "@/lib/auth";
import { getEmployees } from "@/services/employee.service";
import ProfileMenu from "./profile-menu";

export default function HrProfileMenu() {
  const email = getCurrentUser()?.email;
  const [profileName, setProfileName] = useState("");

  useEffect(() => {
    const token = getToken();
    if (!token || !email) return;

    const controller = new AbortController();
    void getEmployees(token, controller.signal).then((employees) => {
      if (controller.signal.aborted) return;
      const profile = employees.find((employee) => employee.workEmail?.trim().toLowerCase() === email.trim().toLowerCase());
      setProfileName(profile?.fullName?.trim() || [profile?.firstName, profile?.lastName].filter(Boolean).join(" "));
    }).catch(() => {
      // The account email remains available if the employee directory cannot load.
    });
    return () => controller.abort();
  }, [email]);

  const initials = profileName.trim().split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join("").toUpperCase() || "HR";

  return <ProfileMenu initials={initials} name={profileName || email || "HR account"} roleLabel="HR Manager" />;
}
