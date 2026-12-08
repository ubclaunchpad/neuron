"use client";

import { Button } from "@/components/primitives/button";
import { Badge } from "@/components/ui/badge";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from "@/components/ui/item";
import { TypographyRegBold, TypographySmall } from "@/components/ui/typography";
import { WithPermission } from "@/components/utils/with-permission";
import { cn } from "@/lib/utils";
import { CoverageStatus } from "@/models/api/coverage";
import { useAuth } from "@/providers/client-auth-provider";
import { createPrng } from "@/utils/prngUtils";
import { backgroundColors } from "@/components/ui/avatar";
import { useMemo } from "react";
import {
  useCoveragePage,
  type CoverageListItem,
} from "../coverage-page-context";
import { FillCoverageButton } from "@/components/coverage/primitives/fill-coverage-button";
import { WithdrawCoverageButton } from "@/components/coverage/primitives/withdraw-coverage-button";

function formatDuration(start: Temporal.Instant, end: Temporal.Instant) {
  const minutes = Math.trunc(start.until(end).total({ unit: "minutes" }));
  if (minutes < 60) return `${minutes} min${minutes === 1 ? "" : "s"}`;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (mins === 0) return `${hours} hour${hours > 1 ? "s" : ""}`;
  return `${hours} hr ${mins} min`;
}

export function CoverageItem({
  coverageRequest,
}: {
  coverageRequest: CoverageListItem;
}) {
  const { user } = useAuth();
  const { openAsideFor } = useCoveragePage();
  const { startAt, endAt } = coverageRequest.shift;

  const color = useMemo(() => {
    const prng = createPrng(coverageRequest.shift.class.name);
    return prng.shuffle(backgroundColors)[0] ?? "#111315";
  }, [coverageRequest.shift.class.name]);

  const isMyRequest = user?.id === coverageRequest.requestingVolunteer.id;
  const isOpen = coverageRequest.status === CoverageStatus.open;

  return (
    <Item
      size="sm"
      className="gap-8 relative shadow-xs has-[button[data-overlay]:hover]:bg-accent"
    >
      {/* Button that covers the entire card */}
      <Button
        data-overlay
        unstyled
        aria-label={`Open coverage request for ${coverageRequest.shift.class.name}`}
        className="absolute inset-0 z-0 cursor-pointer"
        onClick={() => openAsideFor(coverageRequest)}
      />

      <ItemContent className="flex-row gap-4">
        <div
          style={{ "--avatar-bg": color } as React.CSSProperties}
          className={cn(
            "w-1.5 self-stretch translate-0 shrink-0 rounded bg-primary",
            "bg-(--avatar-bg)",
          )}
        />
        <ItemContent className="flex-0 min-w-max">
          <TypographyRegBold className="text-sm font-semibold">
            {startAt.toLocaleString("en-US", {
              hour: "numeric",
              minute: "2-digit",
              hour12: true,
            })}
          </TypographyRegBold>
          <TypographySmall className="text-muted-foreground">
            {formatDuration(startAt, endAt)}
          </TypographySmall>
        </ItemContent>
        <ItemContent className="flex-1! flex-col gap-3 md:flex-col lg:flex-row lg:gap-4">
          <ItemContent className="flex-1!">
            <ItemTitle className="truncate text-[1rem] block w-full max-w-full">
              {coverageRequest.shift.class.name}
            </ItemTitle>
            <ItemDescription className="text-xs line-clamp-1">
              Instructor:{" "}
              {coverageRequest.shift.instructors.length > 0
                ? coverageRequest.shift.instructors
                    .map((i) => `${i.name} ${i.lastName}`)
                    .join(", ")
                : "None assigned"}
            </ItemDescription>
            <ItemDescription className="text-xs line-clamp-1">
              Volunteer(s):{" "}
              {coverageRequest.shift.volunteers.length > 0
                ? coverageRequest.shift.volunteers
                    .map((v) => `${v.name} ${v.lastName}`)
                    .join(", ")
                : "None assigned"}
            </ItemDescription>
          </ItemContent>
          <ItemContent className="flex-1!">
            <ItemTitle className="truncate block w-full max-w-full">
              Requested by:{" "}
              <span className="font-bold">
                {coverageRequest.requestingVolunteer.name}{" "}
                {coverageRequest.requestingVolunteer.lastName}
              </span>
            </ItemTitle>
            <ItemDescription className="text-xs leading-snug line-clamp-1">
              Requested on:{" "}
              {coverageRequest.requestedAt.toLocaleString("en-US", {
                month: "short",
                day: "numeric",
                year: "numeric",
              })}
            </ItemDescription>
          </ItemContent>
        </ItemContent>
      </ItemContent>

      <ItemActions className="ml-auto gap-2 relative z-10 min-w-24 justify-end">
        {isOpen && !isMyRequest && (
          <WithPermission permissions={{ permission: { coverage: ["fill"] } }}>
            <FillCoverageButton item={coverageRequest} />
          </WithPermission>
        )}

        {isOpen && isMyRequest && (
          <WithPermission
            permissions={{ permission: { coverage: ["request"] } }}
          >
            <WithdrawCoverageButton item={coverageRequest} />
          </WithPermission>
        )}

        {!isOpen && (
          <Badge
            variant="colored"
            color={
              coverageRequest.status === CoverageStatus.resolved
                ? "success"
                : "default"
            }
          >
            {coverageRequest.status === CoverageStatus.resolved
              ? "Fulfilled"
              : "Withdrawn"}
          </Badge>
        )}
      </ItemActions>
    </Item>
  );
}
