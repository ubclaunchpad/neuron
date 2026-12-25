"use client";

import { Button } from "@/components/ui/button";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from "@/components/ui/item";
import { formatShortDate } from "@/lib/date-format";
import { Temporal } from "@/lib/temporal";
import { clientApi } from "@/trpc/client";
import { settingsTabParser } from "@/components/settings/settings-dialog";
import { AVAILABILITY_TERM_PARAM } from "@/components/settings/pages/availability/availability-settings-content";
import { parseAsString, useQueryStates } from "nuqs";

/** Asks for the soonest term without an answer; renders nothing otherwise. */
export function DashboardAvailabilityPrompt() {
  const { data: terms } = clientApi.availability.termsNeedingAnswer.useQuery(
    undefined,
    { meta: { suppressToast: true } },
  );
  const [, openSettings] = useQueryStates({
    settings: settingsTabParser,
    [AVAILABILITY_TERM_PARAM]: parseAsString,
  });
  const term = terms?.[0];
  if (!term) return null;

  return (
    <div className="pb-4">
      <Item>
        <ItemContent>
          <ItemTitle>Add your {term.name} availability</ItemTitle>
          {/* Dates first and short, so the two-line clamp keeps them. */}
          <ItemDescription>
            {formatShortDate(Temporal.PlainDate.from(term.startDate))} –{" "}
            {formatShortDate(Temporal.PlainDate.from(term.endDate))}. Tell
            coordinators when you can volunteer.
          </ItemDescription>
        </ItemContent>
        <ItemActions>
          <Button
            size="sm"
            onClick={() =>
              void openSettings({
                settings: "availability",
                [AVAILABILITY_TERM_PARAM]: term.id,
              })
            }
          >
            Add hours
          </Button>
        </ItemActions>
      </Item>
    </div>
  );
}
