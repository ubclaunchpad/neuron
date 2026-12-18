import { cn } from "@/lib/utils";
import { useAuth } from "@/providers/client-auth-provider";
import { clientApi } from "@/trpc/client";
import { Star } from "lucide-react";
import { Button } from "../../primitives/button";
import { Toggle } from "../../ui/toggle";
import { WithPermission } from "../../utils/with-permission";

export function useClassPreference(classId: string) {
  const { user: currentUser } = useAuth();
  const apiUtils = clientApi.useUtils();
  const { data: preferenceData, isPending: preferenceLoading } =
    clientApi.volunteer.getClassPreference.useQuery(
      {
        classId,
      },
      {
        enabled: !!currentUser,
      },
    );

  const { mutate: setPreference, isPending } =
    clientApi.volunteer.setClassPreference.useMutation({
      async onMutate({ classId, preferred }) {
        await apiUtils.volunteer.getClassPreference.cancel({ classId }); // stop in-flight fetches
        const previous = apiUtils.volunteer.getClassPreference.getData({
          classId,
        });

        // optimistically update
        apiUtils.volunteer.getClassPreference.setData(
          { classId },
          { preferred },
        );

        return { previous };
      },
      onError(_, { classId }, ctx) {
        // rollback
        apiUtils.volunteer.getClassPreference.setData(
          { classId },
          ctx?.previous,
        );
      },
      async onSettled(_, __, { classId }) {
        // finally, grab the canonical state from the server
        await apiUtils.volunteer.getClassPreference.invalidate({
          classId,
        });
      },
    });

  return {
    preferred: preferenceData?.preferred ?? false,
    isLoading: preferenceLoading || !preferenceData || !currentUser,
    toggle: (preferred: boolean) => setPreference({ classId, preferred }),
    isPending,
  };
}

export function StarClassButton({
  className,
  classId,
  ...props
}: Omit<
  React.ComponentProps<typeof Button>,
  "children" | "value" | "onChange"
> & {
  classId: string;
}) {
  const { preferred, isLoading, toggle } = useClassPreference(classId);

  return (
    <Button
      variant="outline"
      className={cn(
        "data-[toggle-state=on]:*:[svg]:fill-primary data-[toggle-state=on]:*:[svg]:stroke-primary",
        className,
      )}
      startIcon={<Star />}
      loading={isLoading}
      tooltip="Mark this class as preferred"
      asChild
      {...props}
    >
      <Toggle
        unstyled
        data-toggle-state={preferred ? "on" : "off"}
        pressed={preferred}
        onPressedChange={toggle}
      >
        Star
      </Toggle>
    </Button>
  );
}
