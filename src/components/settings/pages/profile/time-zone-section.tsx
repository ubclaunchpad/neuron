"use client";

import { TimeZoneCombobox } from "@/components/time-zone-combobox";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { authClient } from "@/lib/auth/client";
import { getBetterAuthErrorMessage } from "@/lib/auth/extensions/get-better-auth-error";
import { NEURON_TIMEZONE } from "@/lib/constants";
import { timeZoneLabel } from "@/lib/time-zone";
import { useTimeZones } from "@/providers/client-time-zone-provider";
import { getUserFacingErrorMessage } from "@/trpc/error-message";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";

export function TimeZoneSection({
  savedTimeZone,
}: {
  savedTimeZone: string | null;
}) {
  const { browserTimeZone } = useTimeZones();
  const { refetch: refetchSession } = authClient.useSession();

  const save = useMutation({
    // onError below shows the toast; skip the global one.
    meta: { suppressToast: true },
    mutationFn: async (timeZone: string | null) => {
      const result = await authClient.updateUser({ timeZone });
      if (result.error) {
        throw new Error(getBetterAuthErrorMessage(result.error.code));
      }
      await refetchSession();
    },
    onSuccess: () => toast.success("Time zone saved."),
    onError: (error: Error) => toast.error(getUserFacingErrorMessage(error)),
  });

  const selected = save.isPending ? save.variables : savedTimeZone;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Time Zone</CardTitle>
        <CardDescription>
          Shifts and coverage are shown in this zone, and new class schedules
          start in it. Availability is planned in{" "}
          {timeZoneLabel(NEURON_TIMEZONE)}.
        </CardDescription>
      </CardHeader>

      <CardContent>
        <Field>
          <FieldLabel htmlFor="time-zone">Show times in</FieldLabel>
          <TimeZoneCombobox
            id="time-zone"
            aria-describedby="time-zone-description"
            value={selected ?? null}
            automatic={browserTimeZone}
            pending={save.isPending}
            onValueChange={(timeZone) => save.mutate(timeZone)}
          />
          <FieldDescription id="time-zone-description">
            Automatic follows your browser. Emails and notifications use{" "}
            {timeZoneLabel(NEURON_TIMEZONE)} until you choose a zone.
          </FieldDescription>
        </Field>
      </CardContent>
    </Card>
  );
}
