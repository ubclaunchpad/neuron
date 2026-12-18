"use client";

import { Button as UIButton } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { useImageUrl } from "@/lib/build-image-url";
import { formatScheduleRecurrence, formatTimeRange } from "@/lib/schedule-fmt";
import type { ListClass } from "@/models/class";
import { Check } from "lucide-react";
import type { MouseEventHandler } from "react";
import { cn } from "@/lib/utils";
import { ClassActionsMenu } from "../../primitives/class-actions-menu";
import { Avatar } from "../../../primitives/avatar";
import { TypographyRegBold, TypographySmall } from "../../../ui/typography";

export type ClassCardStaffing = {
  needed: number;
  /** Tint cards that need volunteers and fade fully staffed ones. */
  highlight: boolean;
  onOpenAction: () => void;
};

export function ClassCard({
  classData,
  onClickAction,
  staffing,
}: {
  classData: ListClass;
  onClickAction?: MouseEventHandler<HTMLButtonElement>;
  staffing?: ClassCardStaffing;
}) {
  const imageSrc = useImageUrl(classData.image);

  return (
    <Card
      size="sm"
      className={cn(
        "relative w-full max-w-64.5 has-[button[data-overlay]:hover]:bg-secondary/90 has-[button[data-overlay]:focus-visible]:ring-2 has-[button[data-overlay]:focus-visible]:ring-ring/50",
        staffing?.highlight &&
          (staffing.needed > 0
            ? "bg-amber-50/60 ring-2 ring-amber-400/70"
            : "opacity-60"),
      )}
    >
      {/* Button that covers the entire card*/}
      <UIButton
        data-overlay
        unstyled
        aria-label={`Open ${classData.name}`}
        className="absolute inset-0 cursor-pointer"
        onClick={onClickAction}
      ></UIButton>

      {/* Actions menu (sits above the card-wide press area) */}
      <ClassActionsMenu
        classId={classData.id}
        classLabel={classData.name}
        published={classData.published}
        className="absolute right-6 top-6"
      />

      <CardContent className="flex flex-col gap-2">
        <Avatar
          className="w-full"
          src={imageSrc}
          fallbackText={classData.name}
        />

        <div className="flex flex-col items-start">
          {classData.lowerLevel && classData.upperLevel ? (
            <TypographySmall className="text-primary-muted mb-1">
              {classData.lowerLevel === classData.upperLevel ? (
                <>Level {classData.lowerLevel}</>
              ) : (
                <>
                  Level {classData.lowerLevel}-{classData.upperLevel}
                </>
              )}
            </TypographySmall>
          ) : null}

          <TypographyRegBold className="mb-0.5">
            {classData.name}
          </TypographyRegBold>

          <TypographySmall className="mb-4">
            {classData.schedules.length > 0 ? (
              <>
                {classData.schedules.slice(0, 2).map((schedule, idx) => (
                  <span key={idx} className="block">
                    {formatScheduleRecurrence(schedule.rule, {
                      style: "short",
                    })}{" "}
                    |{" "}
                    {formatTimeRange(
                      schedule.localStartTime,
                      schedule.localEndTime,
                    )}
                  </span>
                ))}
                {classData.schedules.length > 2 && (
                  <span>+{classData.schedules.length - 2} more</span>
                )}
              </>
            ) : (
              <>No schedules</>
            )}
          </TypographySmall>

          {staffing && (
            <button
              type="button"
              className="relative z-10 rounded-full focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
              aria-label={
                staffing.needed > 0
                  ? `Assign volunteers for ${classData.name}: ${staffing.needed} needed`
                  : `Review volunteers for ${classData.name}: fully staffed`
              }
              onClick={staffing.onOpenAction}
            >
              <Badge
                variant="colored"
                color={staffing.needed > 0 ? "warning" : "success"}
                className="cursor-pointer"
              >
                {staffing.needed > 0 ? (
                  `${staffing.needed} ${staffing.needed === 1 ? "volunteer" : "volunteers"} needed`
                ) : (
                  <>
                    <Check /> Staffed
                  </>
                )}
              </Badge>
            </button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
