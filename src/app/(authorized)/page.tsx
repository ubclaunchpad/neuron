"use client";

import { AdminDashboard } from "@/components/dashboard/admin/admin-dashboard";
import { DashboardLayout } from "@/components/dashboard/dashboard-layout";
import { VolunteerDashboard } from "@/components/dashboard/volunteer-dashboard";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Role } from "@/models/interfaces";
import { useAuth } from "@/providers/client-auth-provider";
import { Hammer } from "lucide-react";

export default function HomePage() {
  const { user } = useAuth();

  if (!user) return <DashboardLayout />;

  switch (user.role) {
    case Role.admin:
      return <AdminDashboard />;
    case Role.volunteer:
      return <VolunteerDashboard />;
    case Role.instructor:
      return (
        <DashboardLayout>
          <Empty className="my-9">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Hammer />
              </EmptyMedia>
              <EmptyTitle>Welcome back, {user.name}!</EmptyTitle>
              <EmptyDescription>
                The {Role.getName(user.role)} home page is still under
                construction.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        </DashboardLayout>
      );
  }
}
