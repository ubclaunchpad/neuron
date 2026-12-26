"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { toast } from "sonner";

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
import { useIsMutating } from "@tanstack/react-query";
import { useRefreshClassQueries } from "@/components/classes/use-refresh-class-queries";
import { useTermForm } from "../term-form-provider";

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
  const refreshClassQueries = useRefreshClassQueries();

  const { mutate: deleteTerm, isPending: isDeleting } =
    clientApi.term.delete.useMutation({
      onSuccess: async () => {
        // Unmount now, before the refresh: a still-mounted dialog would
        // refetch the deleted term and fail with "not found".
        flushSync(() => modal.remove());
        toast.success("Term deleted.");
        // Its classes are gone too; let the page close any open class first
        // so the refresh doesn't refetch it and report "not found".
        await onDeleted?.();
        await refreshClassQueries();
      },
    });
  const { submitting } = useTermForm();
  const isUnpublishing =
    useIsMutating({ mutationKey: getMutationKey(clientApi.term.unpublish) }) >
    0;

  const [confirming, setConfirming] = useState(false);
  const deleteRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const pendingFocusRef = useRef<"cancel" | "delete" | null>(null);

  // Move focus to Cancel when entering confirmation so double-Enter never
  // deletes by accident, and return to Delete on cancel.
  useEffect(() => {
    const target = pendingFocusRef.current;
    if (!target) return;
    pendingFocusRef.current = null;
    if (target === "cancel") cancelRef.current?.focus();
    else deleteRef.current?.focus();
  }, [confirming]);

  return (
    <WithPermission permissions={{ permission: { terms: ["delete"] } }}>
      {/* Owns its divider so it disappears with the row when hidden. */}
      <FieldSeparator />
      {/* Collapsed by default so delete is never one stray click away. */}
      <Accordion
        type="single"
        collapsible
        onValueChange={(value) => {
          if (!value) setConfirming(false);
        }}
      >
        <AccordionItem value="danger-zone">
          <AccordionTrigger variant="muted">Danger zone</AccordionTrigger>
          <AccordionContent>
            <div className="pt-5">
              <Field orientation="horizontal">
                <FieldContent className="flex-1">
                  <FieldTitle>Delete term</FieldTitle>
                  <FieldDescription>
                    Deletes &ldquo;{termData.name}&rdquo; and all of its draft
                    classes and schedules, and the availability volunteers gave
                    for it. This can&apos;t be undone.
                  </FieldDescription>
                </FieldContent>
                {confirming ? (
                  <div className="flex shrink-0 items-center gap-2">
                    <Button
                      variant="destructive"
                      size="sm"
                      pending={isDeleting}
                      disabled={submitting || isUnpublishing}
                      onClick={() => deleteTerm({ termId })}
                    >
                      Confirm delete
                    </Button>
                    <Button
                      ref={cancelRef}
                      variant="ghost"
                      size="sm"
                      disabled={isDeleting}
                      onClick={() => {
                        pendingFocusRef.current = "delete";
                        setConfirming(false);
                      }}
                    >
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <Button
                    ref={deleteRef}
                    variant="destructive-outline"
                    size="sm"
                    disabled={submitting || isUnpublishing}
                    onClick={() => {
                      pendingFocusRef.current = "cancel";
                      setConfirming(true);
                    }}
                  >
                    <Trash2 />
                    Delete
                  </Button>
                )}
              </Field>
            </div>
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </WithPermission>
  );
}
