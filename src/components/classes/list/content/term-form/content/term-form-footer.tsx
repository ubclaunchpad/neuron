"use client";

import { Button } from "@/components/ui/button";
import { ConfirmPopover } from "@/components/ui/confirm-popover";
import { DialogClose, DialogFooter } from "@/components/ui/dialog";
import { WithPermission } from "@/components/utils/with-permission";
import { clientApi } from "@/trpc/client";
import { EyeOff } from "lucide-react";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { getMutationKey } from "@trpc/react-query";
import { useIsMutating, useQueryClient } from "@tanstack/react-query";
import { refreshTermQueries, useTermForm } from "../term-form-provider";

const publishPermission = { permission: { terms: ["publish"] } } as const;

export function TermFormFooter() {
  const {
    submitting,
    publishing,
    form,
    editing,
    published,
    termId,
    submitAndPublish,
  } = useTermForm();
  const apiUtils = clientApi.useUtils();
  const queryClient = useQueryClient();

  // Unpublishing is immediate and keeps the dialog open; unsaved edits stay.
  // The Unpublish button unmounts with the published layout, so focus moves to
  // Save & publish rather than dropping to the dialog.
  const focusPublishPending = useRef(false);
  const publishRef = useRef<HTMLButtonElement>(null);
  const { mutate: unpublishTerm, isPending: isUnpublishing } =
    clientApi.term.unpublish.useMutation({
      onSuccess: async () => {
        focusPublishPending.current = true;
        await refreshTermQueries(apiUtils, queryClient);
        toast.success("Term unpublished.");
      },
    });

  // The danger zone's delete lives in the form body; nothing here may run
  // against a term that's being deleted.
  const isDeleting =
    useIsMutating({ mutationKey: getMutationKey(clientApi.term.delete) }) > 0;
  const busy = submitting || isUnpublishing || isDeleting;
  const saveDisabled = (editing && !form.formState.isDirty) || busy;

  // Focus once the button is enabled; it's disabled while the unpublish runs.
  useEffect(() => {
    if (busy || !focusPublishPending.current) return;
    focusPublishPending.current = false;
    publishRef.current?.focus();
  }, [busy]);

  const cancel = (
    <DialogClose
      render={<Button variant="outline" size="sm" disabled={busy} />}
    >
      Cancel
    </DialogClose>
  );
  const save = (
    <Button
      type="submit"
      size="sm"
      pending={submitting}
      disabled={saveDisabled}
    >
      Save
    </Button>
  );

  if (published) {
    return (
      <DialogFooter>
        {termId !== undefined && (
          <WithPermission permissions={publishPermission}>
            <ConfirmPopover
              title="Unpublish this term?"
              description="Volunteers and instructors won't see this term or its classes until you publish it again."
              confirmLabel="Unpublish"
            >
              <Button
                variant="outline"
                size="sm"
                className="sm:mr-auto"
                pending={isUnpublishing}
                disabled={submitting || isDeleting}
                onClick={() => unpublishTerm({ termId })}
              >
                <EyeOff />
                Unpublish
              </Button>
            </ConfirmPopover>
          </WithPermission>
        )}
        {cancel}
        {save}
      </DialogFooter>
    );
  }

  return (
    <DialogFooter>
      {cancel}
      <WithPermission permissions={publishPermission} fallback={save}>
        <Button
          type="submit"
          variant="outline"
          size="sm"
          pending={submitting && !publishing}
          disabled={saveDisabled}
        >
          Save draft
        </Button>
        {/* Publishing an unchanged draft is valid, so this stays enabled. */}
        <Button
          type="button"
          size="sm"
          pending={submitting && publishing}
          ref={publishRef}
          disabled={busy}
          onClick={submitAndPublish}
        >
          Save &amp; publish
        </Button>
      </WithPermission>
    </DialogFooter>
  );
}
