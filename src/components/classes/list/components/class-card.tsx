"use client";

import { SimpleTooltip } from "@/components/ui/tooltip";

import { Button } from "@/components/ui/button";

import { Card, CardContent } from "@/components/ui/card";
import { WithPermission } from "@/components/utils/with-permission";
import { useImageUrl } from "@/lib/build-image-url";
import { formatScheduleRecurrence, formatTimeRange } from "@/lib/schedule-fmt";
import type { ListClass } from "@/models/class";
import EditIcon from "@public/assets/icons/edit.svg";
import Link from "next/link";
import type { MouseEventHandler } from "react";
import { UserAvatar } from "@/components/ui/avatar";
import { TypographyRegBold, TypographySmall } from "../../../ui/typography";

export function ClassCard({
  classData,
  onClickAction,
}: {
  classData: ListClass;
  onClickAction?: MouseEventHandler<HTMLButtonElement>;
}) {
  const imageSrc = useImageUrl(classData.image);

  return (
    <Card
      size="sm"
      className="relative w-full max-w-64.5 has-[button[data-overlay]:hover]:bg-secondary/90 has-[button[data-overlay]:focus-visible]:ring-2 has-[button[data-overlay]:focus-visible]:ring-ring/50"
    >
      {/* Button that covers the entire card*/}
      <button
        type="button"
        data-overlay
        aria-label={`Open ${classData.name}`}
        className="absolute inset-0 cursor-pointer"
        onClick={onClickAction}
      ></button>

      {/* Edit button (prevents bubbling to main press area) */}
      <WithPermission permissions={{ permission: { classes: ["update"] } }}>
        <SimpleTooltip content={"Edit Class"}>
          <Button
            variant="outline"
            size="icon"
            className="absolute right-6 top-6 z-10"
            aria-label={`Edit ${classData.name}`}
            render={
              <Link
                href={{
                  pathname: "/classes/edit",
                  query: { class: classData.id },
                }}
              />
            }
          >
            <EditIcon />
          </Button>
        </SimpleTooltip>
      </WithPermission>

      <CardContent className="flex flex-col gap-2">
        <UserAvatar size="full" src={imageSrc} fallbackText={classData.name} />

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
        </div>
      </CardContent>
    </Card>
  );
}
