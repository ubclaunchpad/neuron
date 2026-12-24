import { SimpleTooltip } from "@/components/ui/tooltip";
import { useAuth } from "@/providers/client-auth-provider";
import { clientApi } from "@/trpc/client";
import { Star } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Toggle } from "../../ui/toggle";

export function StarClassButton({
  className,
  classId,
  ...props
}: Omit<
  React.ComponentProps<typeof Toggle>,
  "children" | "variant" | "value" | "onChange"
> & {
  classId: string;
}) {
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
        void apiUtils.coverage.list.invalidate();
      },
    });

  const isIcon = props.size === "icon" || props.size === "icon-sm";
  if (preferenceLoading || !preferenceData || !currentUser)
    return (
      <Skeleton
        className={
          props.size === "icon-sm" ? "size-8" : isIcon ? "size-9" : "h-9 w-24"
        }
      />
    );
  return (
    <SimpleTooltip content="Mark this class as preferred">
      <Toggle
        {...props}
        variant={isIcon ? "ghost-muted" : "outline"}
        disabled={isPending || props.disabled}
        className={className}
        pressed={preferenceData.preferred}
        onPressedChange={(preferred) => setPreference({ classId, preferred })}
      >
        <Star
          className={
            preferenceData.preferred ? "fill-primary stroke-primary" : undefined
          }
        />{" "}
        <span className={isIcon ? "sr-only" : undefined}>Star</span>
      </Toggle>
    </SimpleTooltip>
  );
}
