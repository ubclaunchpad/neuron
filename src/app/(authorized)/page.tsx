"use client";

import {
  PageLayout,
  PageLayoutContent,
  PageLayoutHeader,
  PageLayoutHeaderContent,
  PageLayoutHeaderTitle,
} from "@/components/page-layout";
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
import { DashboardUpcomingShifts } from "@/components/dashboard/dashboard-upcoming-shifts";
import { DashboardCoverageShifts } from "@/components/dashboard/dashboard-coverage-shifts";
import { DashboardCheckInWidget } from "@/components/dashboard/dashboard-checkin-widget";
import { AdminDashboard } from "@/components/dashboard/admin-dashboard";

function VolunteerDashboard() {
  return (
    <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-2 xl:grid-rows-[minmax(0,1fr)_auto] xl:h-[calc(100dvh-var(--page-header-h)-4.5rem)]">
      <div className="min-w-0 xl:col-start-2 xl:row-start-2">
        <DashboardCheckInWidget />
      </div>
      <div className="min-w-0 h-full xl:col-start-1 xl:row-start-1 xl:row-span-2">
        <DashboardUpcomingShifts />
      </div>
      <div className="min-h-0 min-w-0 xl:col-start-2 xl:row-start-1">
        <DashboardCoverageShifts />
      </div>
    </div>
  );
}

export default function HomePage() {
  const { user } = useAuth();

  if (user?.role === Role.admin) return <AdminDashboard />;

  return (
    <PageLayout>
      <PageLayoutHeader>
        <PageLayoutHeaderContent>
          <PageLayoutHeaderTitle>Home</PageLayoutHeaderTitle>
        </PageLayoutHeaderContent>
      </PageLayoutHeader>

      <PageLayoutContent>
        <div className="px-(--page-gutter) py-9">
          {user?.role === Role.volunteer ? (
            <VolunteerDashboard />
          ) : (
            user && (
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
            )
          )}
        </div>
      </PageLayoutContent>
    </PageLayout>
  );
}
