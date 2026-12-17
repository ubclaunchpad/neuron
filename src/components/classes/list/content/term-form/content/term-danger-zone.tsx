"use client";

import { toast } from "sonner";
import { ConfirmPopover } from "@/components/ui/confirm-popover";

import {
  Field,
  FieldContent,
  FieldDescription,
  FieldSeparator,
  FieldTitle,
} from "@/components/ui/field";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { WithPermission } from "@/components/utils/with-permission";
import { clientApi } from "@/trpc/client";
import { useModal } from "@ebay/nice-modal-react";
import { Trash2 } from "lucide-react";
import type { Term } from "@/models/term";
import { getMutationKey } from "@trpc/react-query";
import { useIsMutating, useQueryClient } from "@tanstack/react-query";
import { refreshTermQueries, useTermForm } from "../term-form-provider";

export function TermDangerZone({
  termId,
  termData,
  onDeleted,
}: {
  termId: string;
  termData: Term;
  onDeleted?: () => Promise<unknown>;
}) {
  const modal = useModal();
  const apiUtils = clientApi.useUtils();
  const queryClient = useQueryClient();

  const { mutate: deleteTerm, isPending: isDeleting } =
    clientApi.term.delete.useMutation({
      onSuccess: async () => {
        // Unmount first: a still-mounted dialog would refetch the deleted
        // term and fail with "not found".
        modal.remove();
        toast.success("Term deleted.");
        // Its classes are gone too; let the page close any open class first
        // so the refresh doesn't refetch it and report "not found".
        await onDeleted?.();
        await refreshTermQueries(apiUtils, queryClient);
      },
    });
  const { submitting } = useTermForm();
  const isUnpublishing =
    useIsMutating({ mutationKey: getMutationKey(clientApi.term.unpublish) }) >
    0;

  return (
    <WithPermission permissions={{ permission: { terms: ["delete"] } }}>
      {/* Owns its divider so it disappears with the row when hidden. */}
      <FieldSeparator />
      {/* Collapsed by default so delete is never one stray click away. */}
      <Accordion type="single" collapsible>
        <AccordionItem value="danger-zone">
          <AccordionTrigger variant="muted">Danger zone</AccordionTrigger>
          <AccordionContent>
            <div className="pt-5">
              <Field orientation="horizontal">
                <FieldContent className="flex-1">
                  <FieldTitle>Delete term</FieldTitle>
                  <FieldDescription>
                    Deletes this term and all of its classes, schedules, and
                    shifts. This can&apos;t be undone.
                  </FieldDescription>
                </FieldContent>
                <ConfirmPopover
                  title={`Delete "${termData.name}"?`}
                  description="All of its classes, schedules, and shifts will be deleted too. This can't be undone."
                  confirmLabel="Delete term"
                  confirmVariant="destructive"
                >
                  <Button
                    onClick={() => deleteTerm({ termId })}
                    variant="destructive-outline"
                    size="sm"
                    pending={isDeleting}
                    disabled={submitting || isUnpublishing}
                  >
                    <Trash2 />
                    Delete
                  </Button>
                </ConfirmPopover>
              </Field>
            </div>
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </WithPermission>
  );
}
