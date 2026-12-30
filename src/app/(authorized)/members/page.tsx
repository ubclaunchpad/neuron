"use client";

import { VerifyUsersView } from "@/components/members/pages/verifiy-users-view";
import { ViewUsersView } from "@/components/members/pages/view-all-users-view";
import { ViewVolunteersView } from "@/components/members/pages/view-volunteers-view";
import {
  PageLayout,
  PageLayoutContent,
  PageLayoutHeader,
  PageLayoutHeaderContent,
  PageLayoutHeaderTitle,
} from "@/components/page-layout";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { clientApi } from "@/trpc/client";
import { parseAsStringEnum, useQueryState } from "nuqs";

enum MembersTabs {
  volunteers = "volunteers",
  users = "users",
  verification = "verification",
}

export default function MembersPage() {
  const [activeTab, setActiveTab] = useQueryState(
    "active",
    parseAsStringEnum<MembersTabs>(Object.values(MembersTabs))
      .withDefault(MembersTabs.volunteers)
      .withOptions({ clearOnDefault: false }),
  );

  const { data: verificationCount } =
    clientApi.user.verificationCount.useQuery();
  const verificationLoaded = verificationCount != undefined;

  return (
    <PageLayout>
      {/* With `fill`, main never scrolls, so a scroll-dependent border or
          shadow would never appear. The header stays borderless. */}
      <PageLayoutHeader border="never" hideShadow>
        <PageLayoutHeaderContent>
          <PageLayoutHeaderTitle>Member Management</PageLayoutHeaderTitle>
        </PageLayoutHeaderContent>
      </PageLayoutHeader>
      {/* `fill` gives the tabs the height below the header, so each view's
          list scrolls itself and nothing overflows the page. The top padding
          keeps the tabs where the header's old gap put them. */}
      <PageLayoutContent fill className="px-(--page-gutter) pt-2">
        <Tabs
          value={activeTab}
          onValueChange={(value) => setActiveTab(value as MembersTabs)}
          className="min-h-0 flex-1"
        >
          {/* The tabs add a gap of 2, so this keeps the old 7 below the list. */}
          <TabsList className="mb-5 grid min-w-fit grid-cols-3 sm:w-1/2">
            <TabsTrigger value={MembersTabs.volunteers}>Volunteers</TabsTrigger>
            <TabsTrigger value={MembersTabs.users}>All Users</TabsTrigger>
            <TabsTrigger value={MembersTabs.verification}>
              <span className="not-sm:hidden">Pending Verification</span>
              <span className="sm:hidden">Pending</span>
              <Badge
                variant="notification"
                style={{
                  display:
                    verificationLoaded && verificationCount > 0
                      ? "block"
                      : "none",
                }}
              >
                {verificationCount}
              </Badge>
            </TabsTrigger>
          </TabsList>
          {/* Each panel is its own element, so it keeps the tab panel role, ID
              and label. The views stay mounted while hidden to keep their
              search and scroll position. */}
          <TabsContent
            keepMounted
            value={MembersTabs.volunteers}
            className="mt-0 flex min-h-0 flex-1 flex-col"
          >
            <ViewVolunteersView className="flex-1" />
          </TabsContent>
          <TabsContent
            keepMounted
            value={MembersTabs.users}
            className="mt-0 flex min-h-0 flex-1 flex-col"
          >
            <ViewUsersView className="flex-1" />
          </TabsContent>
          <TabsContent
            keepMounted
            value={MembersTabs.verification}
            className="mt-0 flex min-h-0 flex-1 flex-col"
          >
            <VerifyUsersView className="flex-1" />
          </TabsContent>
        </Tabs>
      </PageLayoutContent>
    </PageLayout>
  );
}
